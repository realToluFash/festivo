package expo.modules.googlecredential

import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import kotlinx.coroutines.CancellationException
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Sign in with Google through Android's Credential Manager: Google's own account chooser over the app,
 * with its Add account when the device has none (the button flow, not the silent one).
 */
class GoogleCredentialModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleCredential")

    AsyncFunction("signIn") Coroutine { serverClientId: String, nonceHash: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()

      // Without Play services Credential Manager has nobody to ask, and may say so as "no credential".
      if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(activity) != ConnectionResult.SUCCESS) {
        return@Coroutine failed("no Google Play services")
      }

      val option = GetSignInWithGoogleOption.Builder(serverClientId).setNonce(nonceHash).build()
      val request = GetCredentialRequest.Builder().addCredentialOption(option).build()

      try {
        val credential = CredentialManager.create(activity).getCredential(activity, request).credential
        if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
          return@Coroutine failed("not a Google ID token: ${credential.type}")
        }
        mapOf("outcome" to "signedIn", "idToken" to GoogleIdTokenCredential.createFrom(credential.data).idToken)
      } catch (_: GetCredentialCancellationException) {
        mapOf("outcome" to "dismissed")
      } catch (_: NoCredentialException) {
        // The sheet was left with no account chosen or added.
        mapOf("outcome" to "dismissed")
      } catch (error: GetCredentialException) {
        failed(error.type)
      } catch (error: CancellationException) {
        throw error
      } catch (error: Exception) {
        failed(error.javaClass.simpleName)
      }
    }
  }

  private fun failed(reason: String): Map<String, String> = mapOf("outcome" to "failed", "reason" to reason)
}
