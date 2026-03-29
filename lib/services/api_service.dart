import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:firebase_auth/firebase_auth.dart';
import '../config/api_keys.dart';

/// Helper to get the current user's Firebase ID token for server auth.
Future<String?> _getAuthToken() async {
  final user = FirebaseAuth.instance.currentUser;
  if (user == null) return null;
  return await user.getIdToken();
}

/// Common headers with auth token.
Future<Map<String, String>> _authHeaders() async {
  final token = await _getAuthToken();
  return {
    'Content-Type': 'application/json',
    if (token != null) 'Authorization': 'Bearer $token',
  };
}

// ─── AI SERVICE (proxied through server) ────────────────────────
class AIService {
  static Future<Map<String, dynamic>?> formatTask(String input) async {
    if (input.trim().isEmpty) return null;

    try {
      final headers = await _authHeaders();
      final resp = await http.post(
        Uri.parse('${ApiConfig.serverUrl}/api/ai/format-task'),
        headers: headers,
        body: jsonEncode({'input': input}),
      );

      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body);
        if (data['success'] == true) {
          return data['task'] as Map<String, dynamic>;
        }
      }

      return null;
    } catch (e) {
      if (kDebugMode) print('[AIService] Error: $e');
      return null;
    }
  }
}

// ─── DEEPGRAM STT SERVICE (proxied through server) ──────────────
class DeepgramService {
  static Future<String?> transcribe(Uint8List audio, {String mime = 'audio/webm'}) async {
    try {
      if (audio.isEmpty) return null;

      final token = await _getAuthToken();
      final resp = await http.post(
        Uri.parse('${ApiConfig.serverUrl}/api/ai/transcribe'),
        headers: {
          'Content-Type': mime,
          if (token != null) 'Authorization': 'Bearer $token',
        },
        body: audio,
      );

      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body);
        if (data['success'] == true) {
          return data['transcript'] as String?;
        }
      }

      return null;
    } catch (e) {
      if (kDebugMode) print('[DeepgramService] Error: $e');
      return null;
    }
  }
}

// ─── FIREBASE STORAGE SERVICE ───────────────────────────────────
class StorageService {
  static Future<String?> upload({
    required String path,
    required Uint8List bytes,
    String contentType = 'application/octet-stream',
  }) async {
    try {
      final headers = await _authHeaders();
      final resp = await http.post(
        Uri.parse('${ApiConfig.serverUrl}/api/storage/upload'),
        headers: headers,
        body: jsonEncode({
          'fileName': path,
          'data': base64Encode(bytes),
          'mimeType': contentType,
        }),
      );

      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body);
        if (data['success'] == true) {
          return data['url'] as String?;
        }
      }

      return null;
    } catch (e) {
      if (kDebugMode) print('[StorageService] Error: $e');
      return null;
    }
  }
}
