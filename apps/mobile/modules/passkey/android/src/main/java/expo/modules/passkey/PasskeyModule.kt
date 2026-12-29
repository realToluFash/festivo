package expo.modules.passkey

import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException

/** Android's Credential Manager sheet, taking and answering the WebAuthn JSON a browser would (sc-86888). */
class PasskeyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Passkey")

    Function("biometry") { "none" }

    // Any refusal, a certificate assetlinks.json does not list among them, goes back as after a cancel.
    AsyncFunction("make") Coroutine { optionsJson: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      try {
        val response = CredentialManager.create(activity)
          .createCredential(activity, CreatePublicKeyCredentialRequest(optionsJson))
        if (response !is CreatePublicKeyCredentialResponse) {
          return@Coroutine closed("not a passkey: ${response.type}")
        }
        mapOf("outcome" to "done", "credential" to response.registrationResponseJson)
      } catch (error: CreateCredentialException) {
        closed(error.type)
      } catch (error: CancellationException) {
        throw error
      } catch (error: Exception) {
        closed(error.javaClass.simpleName)
      }
    }

    AsyncFunction("use") Coroutine { optionsJson: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val request = GetCredentialRequest.Builder()
        .addCredentialOption(GetPublicKeyCredentialOption(optionsJson))
        .build()
      try {
        val credential = CredentialManager.create(activity).getCredential(activity, request).credential
        if (credential !is PublicKeyCredential) {
          return@Coroutine closed("not a passkey: ${credential.type}")
        }
        mapOf("outcome" to "done", "credential" to credential.authenticationResponseJson)
      } catch (error: GetCredentialException) {
        closed(error.type)
      } catch (error: CancellationException) {
        throw error
      } catch (error: Exception) {
        closed(error.javaClass.simpleName)
      }
    }
  }

  private fun closed(reason: String): Map<String, String> = mapOf("outcome" to "closed", "reason" to reason)
}
