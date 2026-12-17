package com.zihozium.mateunjari

import android.app.Activity
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialInterruptedException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlin.coroutines.cancellation.CancellationException

/**
 * 구글 로그인(Credential Manager). nonce 는 쓰지 않아요.
 * Firebase 웹 SDK 의 GoogleAuthProvider.credential(idToken) 은 nonce 없이 idToken 만 있으면 되고,
 * nonce 를 구글에 해시로 보내면 Firebase 쪽에도 원본 nonce 를 함께 넘겨야 해서 오히려 실패하기 쉬워요.
 */
object GoogleSignIn {
    /** 성공하면 idToken, 실패하면 웹에 알려 줄 코드를 담아요. 토큰은 로그에 남기지 않아요. */
    sealed class Result {
        data class Token(val idToken: String) : Result()
        data class Failure(val code: String) : Result()
    }

    suspend fun signIn(activity: Activity, webClientId: String): Result {
        return try {
            val option = GetSignInWithGoogleOption.Builder(webClientId).build()
            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
            val response = CredentialManager.create(activity).getCredential(activity, request)
            val cred = response.credential
            if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                Result.Token(GoogleIdTokenCredential.createFrom(cred.data).idToken)
            } else {
                Result.Failure("error")
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: GetCredentialCancellationException) {
            Result.Failure("cancelled")
        } catch (e: NoCredentialException) {
            Result.Failure("no-account")
        } catch (e: GetCredentialProviderConfigurationException) {
            Result.Failure("no-provider")
        } catch (e: GetCredentialInterruptedException) {
            Result.Failure("network")
        } catch (e: GetCredentialException) {
            Result.Failure("config")
        } catch (e: GoogleIdTokenParsingException) {
            Result.Failure("error")
        } catch (e: Exception) {
            Result.Failure("error")
        }
    }

    suspend fun signOut(activity: Activity) {
        try {
            CredentialManager.create(activity).clearCredentialState(ClearCredentialStateRequest())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // 정리하지 못해도 웹 쪽 로그아웃은 계속돼요.
        }
    }
}
