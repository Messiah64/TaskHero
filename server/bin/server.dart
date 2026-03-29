import 'dart:convert';
import 'dart:io';
import 'package:shelf/shelf.dart';
import 'package:shelf/shelf_io.dart' as shelf_io;
import 'package:shelf_router/shelf_router.dart';
import 'package:shelf_cors_headers/shelf_cors_headers.dart';
import 'package:googleapis_auth/auth_io.dart';
import 'package:http/http.dart' as http;

late AutoRefreshingAuthClient _authClient;
late String _projectId;
late String _bucketName;

// API keys loaded from environment or .env file
late String _openaiKey;
late String _deepgramKey;

const int _maxInputLength = 5000;

Future<void> main() async {
  // Load environment variables from .env file (project root)
  _loadEnv();

  // Load service account credentials
  final credFile = _findCredentialsFile();
  if (credFile == null) {
    print('ERROR: No Firebase service account JSON found in project root.');
    print('Place your *-firebase-adminsdk-*.json file in the project root.');
    exit(1);
  }

  print('Using credentials: ${credFile.path}');
  final credJson = jsonDecode(await credFile.readAsString()) as Map<String, dynamic>;
  _projectId = credJson['project_id'] as String;
  _bucketName = '$_projectId.firebasestorage.app';

  // Authenticate with Google Cloud
  final credentials = ServiceAccountCredentials.fromJson(credJson);
  _authClient = await clientViaServiceAccount(credentials, [
    'https://www.googleapis.com/auth/cloud-platform',
    'https://www.googleapis.com/auth/firebase.storage',
    'https://www.googleapis.com/auth/generative-language',
  ]);

  print('Authenticated as: ${credJson['client_email']}');
  print('Project: $_projectId');

  // Set up routes
  final router = Router();

  router.get('/api/health', _healthCheck);
  router.post('/api/ai/format-task', _formatTask);
  router.post('/api/ai/transcribe', _transcribeAudio);
  router.post('/api/storage/upload', _uploadFile);
  router.get('/api/storage/list', _listFiles);
  router.get('/api/storage/buckets', _listBuckets);
  router.post('/api/tasks/complete', _completeTask);

  // Add CORS middleware, auth middleware, and request logging
  final handler = const Pipeline()
      .addMiddleware(corsHeaders())
      .addMiddleware(_authMiddleware())
      .addMiddleware(logRequests())
      .addHandler(router.call);

  final server = await shelf_io.serve(handler, InternetAddress.anyIPv4, 8080);
  print('');
  print('TaskHero Server running at http://localhost:${server.port}');
  print('');
  print('Endpoints:');
  print('  GET  /api/health            - Health check (no auth)');
  print('  POST /api/ai/format-task    - AI task formatting (Gemini)');
  print('  POST /api/ai/transcribe     - Speech-to-text (Deepgram)');
  print('  POST /api/storage/upload    - Upload file to Firebase Storage');
  print('  GET  /api/storage/list      - List files in Firebase Storage');
  print('  GET  /api/storage/buckets   - List all storage buckets');
  print('  POST /api/tasks/complete    - Complete task + update earnings');
  print('');
}

// ─── Load .env file ──────────────────────────────────────────────
void _loadEnv() {
  // Check environment variables first, then fall back to .env file
  _openaiKey = Platform.environment['OPENAI_API_KEY'] ?? '';
  _deepgramKey = Platform.environment['DEEPGRAM_API_KEY'] ?? '';

  if (_openaiKey.isEmpty || _deepgramKey.isEmpty) {
    // Try loading from .env file in project root
    final envLocations = [
      File('${Directory.current.parent.path}/.env'),
      File('${Directory.current.path}/.env'),
      File('${Directory.current.parent.path}/server/.env'),
    ];

    for (final envFile in envLocations) {
      if (envFile.existsSync()) {
        print('Loading env from: ${envFile.path}');
        final lines = envFile.readAsLinesSync();
        for (final line in lines) {
          if (line.trim().isEmpty || line.startsWith('#')) continue;
          final parts = line.split('=');
          if (parts.length >= 2) {
            final key = parts[0].trim();
            final value = parts.sublist(1).join('=').trim();
            if (key == 'OPENAI_API_KEY' && _openaiKey.isEmpty) {
              _openaiKey = value;
            } else if (key == 'DEEPGRAM_API_KEY' && _deepgramKey.isEmpty) {
              _deepgramKey = value;
            }
          }
        }
        break;
      }
    }
  }

  if (_openaiKey.isEmpty || _openaiKey == 'YOUR_OPENAI_API_KEY_HERE') {
    print('WARNING: OPENAI_API_KEY not set. AI formatting will not work.');
  }
  if (_deepgramKey.isEmpty || _deepgramKey == 'YOUR_DEEPGRAM_API_KEY_HERE') {
    print('WARNING: DEEPGRAM_API_KEY not set. Transcription will not work.');
  }
}

// ─── Firebase Auth Middleware ────────────────────────────────────
Middleware _authMiddleware() {
  return (Handler innerHandler) {
    return (Request request) async {
      // Skip auth for health check and CORS preflight
      if (request.url.path == 'api/health' || request.method == 'OPTIONS') {
        return innerHandler(request);
      }

      final authHeader = request.headers['authorization'];
      if (authHeader == null || !authHeader.startsWith('Bearer ')) {
        return Response.forbidden(
          jsonEncode({'error': 'Missing or invalid Authorization header'}),
          headers: {'content-type': 'application/json'},
        );
      }

      final idToken = authHeader.substring(7);

      // Verify the Firebase ID token via Google's tokeninfo endpoint
      try {
        final verifyUrl = Uri.parse(
          'https://www.googleapis.com/identitytoolkit/v3/relyingparty/getAccountInfo',
        );
        final verifyResp = await _authClient.post(
          verifyUrl,
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'idToken': idToken}),
        );

        if (verifyResp.statusCode != 200) {
          return Response.forbidden(
            jsonEncode({'error': 'Invalid or expired token'}),
            headers: {'content-type': 'application/json'},
          );
        }

        final verifyData = jsonDecode(verifyResp.body) as Map<String, dynamic>;
        final users = verifyData['users'] as List?;
        if (users == null || users.isEmpty) {
          return Response.forbidden(
            jsonEncode({'error': 'Invalid token - no user found'}),
            headers: {'content-type': 'application/json'},
          );
        }

        // Attach user ID to request for downstream handlers
        final userId = users[0]['localId'] as String;
        final updatedRequest = request.change(
          headers: {'x-user-id': userId},
        );

        return innerHandler(updatedRequest);
      } catch (e) {
        print('Auth verification error: $e');
        return Response.forbidden(
          jsonEncode({'error': 'Authentication failed'}),
          headers: {'content-type': 'application/json'},
        );
      }
    };
  };
}

File? _findCredentialsFile() {
  // Look in project root (one level up from server/)
  final projectRoot = Directory.current.parent;
  final candidates = [
    ...projectRoot.listSync().whereType<File>(),
    ...Directory.current.listSync().whereType<File>(),
  ];
  for (final file in candidates) {
    if (file.path.endsWith('.json') &&
        file.path.contains('firebase-adminsdk')) {
      return file;
    }
  }
  return null;
}

// ─── Health Check ───────────────────────────────────────────────
Response _healthCheck(Request request) {
  return Response.ok(
    jsonEncode({
      'status': 'ok',
      'project': _projectId,
      'services': ['gemini-ai', 'deepgram-stt', 'firebase-storage'],
    }),
    headers: {'content-type': 'application/json'},
  );
}

// ─── Gemini AI: Format Task ─────────────────────────────────────
Future<Response> _formatTask(Request request) async {
  try {
    final body = jsonDecode(await request.readAsString()) as Map<String, dynamic>;
    final userInput = body['input'] as String? ?? '';

    if (userInput.trim().isEmpty) {
      return Response(400,
          body: jsonEncode({'error': 'Missing "input" field'}),
          headers: {'content-type': 'application/json'});
    }

    if (userInput.length > _maxInputLength) {
      return Response(400,
          body: jsonEncode({'error': 'Input too long (max $_maxInputLength characters)'}),
          headers: {'content-type': 'application/json'});
    }

    final prompt = '''
You are TaskHero AI, helping SUTD students format task requests into structured JSON.

Given this task description from a student, extract and format it into a structured task.

SUTD Campus Context:
- Campus is compact, walking between buildings takes 5-10 min
- Canteen is in Building 2, Level 2
- Most buildings have 5-8 levels
- Hostel is a separate building on campus
- Nearby: Changi City Point mall (10min walk), Expo MRT
- Standard meal prices: \$3-6 SGD
- Students value time highly during exam periods

Compensation Guidelines (in SGD):
- Base rate: \$5/hour
- Simple food pickup (15min): \$2-4
- Off-campus errand (30min): \$5-8
- Tutoring (60min): \$10-20
- Tech help (30min): \$5-10
- Urgent premium: +\$2

Categories (pick one): "Food & Supplies", "Academic Help", "Campus Errands", "Tech & Making", "Social & Events", "Marketplace"

Student's request: "$userInput"

Return ONLY valid JSON with this exact structure, no markdown, no explanation:
{
  "title": "emoji + short title (max 50 chars)",
  "description": "clear instructions with locations",
  "category": "one of the 6 categories above",
  "estimated_minutes": number,
  "suggested_compensation": number (in SGD, with 2 decimals),
  "urgency": "normal" or "urgent" or "emergency",
  "pickup": {"building": "...", "level": "...", "landmark": "..."},
  "delivery": {"building": "...", "level": "...", "landmark": "..."}
}''';

    // Call Gemini API
    final url = Uri.parse(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
    );

    final geminiResponse = await _authClient.post(
      url,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'contents': [
          {
            'parts': [
              {'text': prompt}
            ]
          }
        ],
        'generationConfig': {
          'temperature': 0.3,
          'maxOutputTokens': 1024,
          'responseMimeType': 'application/json',
        }
      }),
    );

    if (geminiResponse.statusCode != 200) {
      print('Gemini API error: ${geminiResponse.statusCode}');
      print('Body: ${geminiResponse.body}');
      return Response(502,
          body: jsonEncode({'error': 'AI service temporarily unavailable'}),
          headers: {'content-type': 'application/json'});
    }

    final geminiData = jsonDecode(geminiResponse.body) as Map<String, dynamic>;
    final candidates = geminiData['candidates'] as List?;
    if (candidates == null || candidates.isEmpty) {
      return Response(502,
          body: jsonEncode({'error': 'No response from AI service'}),
          headers: {'content-type': 'application/json'});
    }

    final text = candidates[0]['content']['parts'][0]['text'] as String;
    final taskJson = jsonDecode(text) as Map<String, dynamic>;

    // Validate required fields
    final requiredFields = ['title', 'description', 'category', 'suggested_compensation'];
    for (final field in requiredFields) {
      if (!taskJson.containsKey(field)) {
        return Response(502,
            body: jsonEncode({'error': 'AI returned incomplete task data'}),
            headers: {'content-type': 'application/json'});
      }
    }

    // Validate compensation bounds
    final compensation = (taskJson['suggested_compensation'] as num?)?.toDouble() ?? 0;
    if (compensation < 0.50 || compensation > 500) {
      taskJson['suggested_compensation'] = compensation.clamp(0.50, 500.0);
    }

    return Response.ok(
      jsonEncode({
        'success': true,
        'task': taskJson,
        'raw_input': userInput,
      }),
      headers: {'content-type': 'application/json'},
    );
  } catch (e, stack) {
    print('Error in format-task: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}

// ─── Deepgram: Transcribe Audio ─────────────────────────────────
Future<Response> _transcribeAudio(Request request) async {
  try {
    if (_deepgramKey.isEmpty || _deepgramKey == 'YOUR_DEEPGRAM_API_KEY_HERE') {
      return Response(503,
          body: jsonEncode({'error': 'Transcription service not configured'}),
          headers: {'content-type': 'application/json'});
    }

    final contentType = request.headers['content-type'] ?? 'audio/webm';
    final audioBytes = await request.read().expand((chunk) => chunk).toList();

    if (audioBytes.isEmpty) {
      return Response(400,
          body: jsonEncode({'error': 'Empty audio data'}),
          headers: {'content-type': 'application/json'});
    }

    // 10MB limit for audio
    if (audioBytes.length > 10 * 1024 * 1024) {
      return Response(400,
          body: jsonEncode({'error': 'Audio too large (max 10MB)'}),
          headers: {'content-type': 'application/json'});
    }

    print('[Deepgram] Transcribing ${audioBytes.length} bytes...');

    final resp = await http.post(
      Uri.parse('https://api.deepgram.com/v1/listen?model=nova-2-general&smart_format=true'),
      headers: {
        'Authorization': 'Token $_deepgramKey',
        'Content-Type': contentType,
      },
      body: audioBytes,
    );

    if (resp.statusCode == 200) {
      final data = jsonDecode(resp.body);
      final transcript = data['results']?['channels']?[0]?['alternatives']?[0]?['transcript'] as String?;

      return Response.ok(
        jsonEncode({
          'success': true,
          'transcript': transcript ?? '',
        }),
        headers: {'content-type': 'application/json'},
      );
    }

    print('[Deepgram] Error: ${resp.statusCode} ${resp.body}');
    return Response(502,
        body: jsonEncode({'error': 'Transcription service temporarily unavailable'}),
        headers: {'content-type': 'application/json'});
  } catch (e, stack) {
    print('Error in transcribe: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}

// ─── Complete Task + Update Earnings (server-side) ──────────────
Future<Response> _completeTask(Request request) async {
  try {
    final userId = request.headers['x-user-id'];
    if (userId == null) {
      return Response.forbidden(
        jsonEncode({'error': 'User not authenticated'}),
        headers: {'content-type': 'application/json'},
      );
    }

    final body = jsonDecode(await request.readAsString()) as Map<String, dynamic>;
    final taskId = body['taskId'] as String?;

    if (taskId == null || taskId.isEmpty) {
      return Response(400,
          body: jsonEncode({'error': 'Missing taskId'}),
          headers: {'content-type': 'application/json'});
    }

    // Read the task from Firestore via REST API
    final taskUrl = Uri.parse(
      'https://firestore.googleapis.com/v1/projects/$_projectId/databases/(default)/documents/tasks/$taskId',
    );
    final taskResp = await _authClient.get(taskUrl);

    if (taskResp.statusCode != 200) {
      return Response(404,
          body: jsonEncode({'error': 'Task not found'}),
          headers: {'content-type': 'application/json'});
    }

    final taskDoc = jsonDecode(taskResp.body) as Map<String, dynamic>;
    final fields = taskDoc['fields'] as Map<String, dynamic>;

    final posterId = fields['posterId']?['stringValue'] as String?;
    final heroId = fields['heroId']?['stringValue'] as String?;
    final status = fields['status']?['stringValue'] as String?;

    // Authorization: only the poster can mark a task as completed
    if (userId != posterId) {
      return Response.forbidden(
        jsonEncode({'error': 'Only the task poster can complete a task'}),
        headers: {'content-type': 'application/json'},
      );
    }

    if (status != 'accepted') {
      return Response(400,
          body: jsonEncode({'error': 'Task must be in accepted status to complete'}),
          headers: {'content-type': 'application/json'});
    }

    if (heroId == null || heroId.isEmpty) {
      return Response(400,
          body: jsonEncode({'error': 'No hero assigned to this task'}),
          headers: {'content-type': 'application/json'});
    }

    // Get compensation amount
    final compensationField = fields['compensation'];
    double compensation = 0;
    if (compensationField?['doubleValue'] != null) {
      compensation = (compensationField!['doubleValue'] as num).toDouble();
    } else if (compensationField?['integerValue'] != null) {
      compensation = double.parse(compensationField!['integerValue'] as String);
    }

    final heroEarnings = compensation * 0.95; // 5% platform fee

    // Update the task status to completed
    final updateTaskUrl = Uri.parse(
      'https://firestore.googleapis.com/v1/projects/$_projectId/databases/(default)/documents/tasks/$taskId?updateMask.fieldPaths=status&updateMask.fieldPaths=completedAt',
    );
    await _authClient.patch(
      updateTaskUrl,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'fields': {
          'status': {'stringValue': 'completed'},
          'completedAt': {'timestampValue': DateTime.now().toUtc().toIso8601String()},
        }
      }),
    );

    // Update hero earnings via Firestore REST (read-modify-write)
    final heroUrl = Uri.parse(
      'https://firestore.googleapis.com/v1/projects/$_projectId/databases/(default)/documents/users/$heroId',
    );
    final heroResp = await _authClient.get(heroUrl);

    if (heroResp.statusCode == 200) {
      final heroDoc = jsonDecode(heroResp.body) as Map<String, dynamic>;
      final heroFields = heroDoc['fields'] as Map<String, dynamic>;

      double currentTotal = _getNumericField(heroFields, 'totalEarned');
      double currentMonth = _getNumericField(heroFields, 'thisMonthEarned');
      int currentCompleted = _getIntField(heroFields, 'tasksCompleted');

      final updateHeroUrl = Uri.parse(
        'https://firestore.googleapis.com/v1/projects/$_projectId/databases/(default)/documents/users/$heroId'
        '?updateMask.fieldPaths=totalEarned&updateMask.fieldPaths=thisMonthEarned&updateMask.fieldPaths=tasksCompleted',
      );
      await _authClient.patch(
        updateHeroUrl,
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'fields': {
            'totalEarned': {'doubleValue': currentTotal + heroEarnings},
            'thisMonthEarned': {'doubleValue': currentMonth + heroEarnings},
            'tasksCompleted': {'integerValue': '${currentCompleted + 1}'},
          }
        }),
      );
    }

    return Response.ok(
      jsonEncode({
        'success': true,
        'heroEarnings': heroEarnings,
        'taskId': taskId,
      }),
      headers: {'content-type': 'application/json'},
    );
  } catch (e, stack) {
    print('Error in complete-task: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}

double _getNumericField(Map<String, dynamic> fields, String key) {
  final field = fields[key];
  if (field == null) return 0;
  if (field['doubleValue'] != null) return (field['doubleValue'] as num).toDouble();
  if (field['integerValue'] != null) return double.parse(field['integerValue'] as String);
  return 0;
}

int _getIntField(Map<String, dynamic> fields, String key) {
  final field = fields[key];
  if (field == null) return 0;
  if (field['integerValue'] != null) return int.parse(field['integerValue'] as String);
  if (field['doubleValue'] != null) return (field['doubleValue'] as num).toInt();
  return 0;
}

// ─── Firebase Storage: Upload ───────────────────────────────────
Future<Response> _uploadFile(Request request) async {
  try {
    final contentType = request.headers['content-type'] ?? '';

    if (contentType.contains('application/json')) {
      final body = jsonDecode(await request.readAsString()) as Map<String, dynamic>;
      final fileName = body['fileName'] as String? ?? 'upload_${DateTime.now().millisecondsSinceEpoch}';
      final base64Data = body['data'] as String? ?? '';
      final mimeType = body['mimeType'] as String? ?? 'application/octet-stream';

      if (base64Data.isEmpty) {
        return Response(400,
            body: jsonEncode({'error': 'Missing "data" field (base64)'}),
            headers: {'content-type': 'application/json'});
      }

      final bytes = base64Decode(base64Data);
      final storagePath = 'taskhero/$fileName';

      final uploadUrl = Uri.parse(
        'https://storage.googleapis.com/upload/storage/v1/b/$_bucketName/o'
        '?uploadType=media&name=$storagePath',
      );

      final uploadResponse = await _authClient.post(
        uploadUrl,
        headers: {'Content-Type': mimeType},
        body: bytes,
      );

      if (uploadResponse.statusCode != 200) {
        print('Storage upload error: ${uploadResponse.statusCode}');
        return Response(502,
            body: jsonEncode({'error': 'Storage upload failed'}),
            headers: {'content-type': 'application/json'});
      }

      final uploadData = jsonDecode(uploadResponse.body);
      final publicUrl =
          'https://storage.googleapis.com/$_bucketName/$storagePath';

      return Response.ok(
        jsonEncode({
          'success': true,
          'path': storagePath,
          'url': publicUrl,
          'size': uploadData['size'],
          'contentType': uploadData['contentType'],
        }),
        headers: {'content-type': 'application/json'},
      );
    }

    return Response(400,
        body: jsonEncode({'error': 'Send JSON with fileName, data (base64), mimeType'}),
        headers: {'content-type': 'application/json'});
  } catch (e, stack) {
    print('Error in upload: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}

// ─── Firebase Storage: List Files ───────────────────────────────
Future<Response> _listFiles(Request request) async {
  try {
    final prefix = request.url.queryParameters['prefix'] ?? 'taskhero/';
    final listUrl = Uri.parse(
      'https://storage.googleapis.com/storage/v1/b/$_bucketName/o?prefix=$prefix',
    );

    final listResponse = await _authClient.get(listUrl);

    if (listResponse.statusCode != 200) {
      return Response(502,
          body: jsonEncode({'error': 'Storage list failed'}),
          headers: {'content-type': 'application/json'});
    }

    final data = jsonDecode(listResponse.body) as Map<String, dynamic>;
    final items = (data['items'] as List? ?? []).map((item) {
      return {
        'name': item['name'],
        'size': item['size'],
        'contentType': item['contentType'],
        'updated': item['updated'],
      };
    }).toList();

    return Response.ok(
      jsonEncode({'files': items, 'count': items.length}),
      headers: {'content-type': 'application/json'},
    );
  } catch (e, stack) {
    print('Error in list: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}

// ─── Firebase Storage: List Buckets ─────────────────────────────
Future<Response> _listBuckets(Request request) async {
  try {
    final bucketsUrl = Uri.parse(
      'https://storage.googleapis.com/storage/v1/b?project=$_projectId',
    );
    final bucketsResponse = await _authClient.get(bucketsUrl);

    if (bucketsResponse.statusCode != 200) {
      return Response(502,
          body: jsonEncode({'error': 'Failed to list buckets'}),
          headers: {'content-type': 'application/json'});
    }

    final data = jsonDecode(bucketsResponse.body) as Map<String, dynamic>;
    final buckets = (data['items'] as List? ?? [])
        .map((b) => {'name': b['name'], 'location': b['location']})
        .toList();

    return Response.ok(
      jsonEncode({'buckets': buckets, 'count': buckets.length}),
      headers: {'content-type': 'application/json'},
    );
  } catch (e, stack) {
    print('Error in listBuckets: $e\n$stack');
    return Response(500,
        body: jsonEncode({'error': 'Internal server error'}),
        headers: {'content-type': 'application/json'});
  }
}
