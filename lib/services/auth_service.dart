import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'firestore_service.dart';

class AuthService {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  final FirestoreService _firestoreService = FirestoreService();

  // Get current user
  User? get currentUser => _auth.currentUser;

  // Auth state changes stream
  Stream<User?> get authStateChanges => _auth.authStateChanges();

  // Sign in with Google (Web-optimized)
  Future<UserCredential?> signInWithGoogle() async {
    try {
      final GoogleAuthProvider googleProvider = GoogleAuthProvider();
      googleProvider.setCustomParameters({
        'prompt': 'select_account',
      });

      final UserCredential userCredential =
          await _auth.signInWithPopup(googleProvider);

      // Create or update user profile in Firestore
      if (userCredential.user != null) {
        try {
          await _firestoreService.createOrUpdateUserProfile(userCredential.user!);
        } catch (e) {
          if (kDebugMode) print('[Auth] Warning: Failed to create/update profile: $e');
        }
      }

      return userCredential;
    } on FirebaseAuthException catch (e) {
      if (kDebugMode) print('[Auth] FirebaseAuthException: ${e.code}');
      return null;
    } catch (e) {
      if (kDebugMode) print('[Auth] ERROR: $e');
      return null;
    }
  }

  // Sign out
  Future<void> signOut() async {
    await _auth.signOut();
  }
}
