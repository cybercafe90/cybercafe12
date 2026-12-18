package com.babacybercafe.admin

import android.os.Bundle
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.graphics.Color
import android.view.View
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.io.OutputStreamWriter
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {
    private val navy = Color.rgb(7, 20, 38)
    private val panel = Color.rgb(16, 34, 57)
    private val cyan = Color.rgb(0, 217, 245)
    private val prefs by lazy { getSharedPreferences("admin_config", Context.MODE_PRIVATE) }
    private val secure by lazy {
        val key = MasterKey.Builder(this).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
        EncryptedSharedPreferences.create(this, "admin_secure", key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM)
    }
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var root: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        showEntry()
    }

    private fun baseLayout(title: String) {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 34, 24, 24)
            setBackgroundColor(navy)
        }
        setContentView(ScrollView(this).apply { addView(root) })
        label("BABA'S CYBER CAFE", 13, cyan, true)
        label(title, 27, Color.WHITE, true)
        label("YOUR TRUST, OUR SERVICE.", 12, 0xFF9FB3C8.toInt(), false)
        space(22)
    }

    private fun label(text: String, size: Int, color: Int, bold: Boolean) {
        root.addView(TextView(this).apply {
            this.text = text; textSize = size.toFloat(); setTextColor(color)
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, 4, 0, 8)
        })
    }

    private fun field(hint: String, secret: Boolean = false): EditText {
        val e = EditText(this).apply {
            this.hint = hint; setHintTextColor(0xFF91A4B8.toInt()); setTextColor(Color.WHITE)
            textSize = 15f; setSingleLine(true); setPadding(16, 12, 16, 12)
            setBackgroundColor(panel)
            if (secret) inputType = 129
        }
        root.addView(e, LinearLayout.LayoutParams(-1, 54).apply { bottomMargin = 12 })
        return e
    }

    private fun button(text: String, action: () -> Unit) {
        root.addView(Button(this).apply {
            this.text = text; setTextColor(navy); setBackgroundColor(cyan)
            isAllCaps = false; textSize = 15f; setOnClickListener { action() }
        }, LinearLayout.LayoutParams(-1, 54).apply { bottomMargin = 12 })
    }

    private fun space(h: Int) { root.addView(View(this), LinearLayout.LayoutParams(1, h)) }

    private fun showEntry() {
        baseLayout("Secure Admin Access")
        label("Private owner application. Only an account with the owner role can sign in.", 14, Color.LTGRAY, false)
        val project = field("Supabase Project URL").apply { setText(prefs.getString("url", "")) }
        val anon = field("Supabase publishable / anon key").apply { setText(prefs.getString("anon", "")) }
        val email = field("Owner email").apply { setText(prefs.getString("email", "")); inputType = 33 }
        val password = field("Owner password", true)
        button("SAVE CONFIGURATION") {
            val u = project.text.toString().trim().trimEnd('/')
            val k = anon.text.toString().trim()
            if (!u.startsWith("https://") || !u.contains(".supabase.co") || k.isBlank()) {
                toast("Enter a valid Supabase URL and public anon key."); return@button
            }
            prefs.edit().putString("url", u).putString("anon", k).apply()
            toast("Configuration saved on this device.")
        }
        button("SIGN IN SECURELY") {
            val u = project.text.toString().trim().trimEnd('/')
            val k = anon.text.toString().trim()
            val mail = email.text.toString().trim()
            val pass = password.text.toString()
            if (!u.startsWith("https://") || k.isBlank() || mail.isBlank() || pass.isBlank()) {
                toast("Complete configuration and owner credentials."); return@button
            }
            prefs.edit().putString("url", u).putString("anon", k).putString("email", mail).apply()
            setBusy(true)
            io.execute {
                try {
                    val json = request(u + "/auth/v1/token?grant_type=password", k, null,
                        JSONObject().put("email", mail).put("password", pass))
                    val token = json.getString("access_token")
                    verifyOwner(u, k, token, json.getJSONObject("user").getString("id"))
                    secure.edit().putString("refresh_token", json.getString("refresh_token")).apply()
                    runOnUiThread { setBusy(false); showBiometricSetup() }
                } catch (e: Exception) { runOnUiThread { setBusy(false); toast(e.message ?: "Sign-in failed.") } }
            }
        }
        if (!secure.getString("refresh_token", null).isNullOrBlank()) {
            button("UNLOCK WITH BIOMETRICS") { unlockBiometric() }
        }
        label("Use only the Supabase publishable/anon key, never a service-role key. All owner authorization is checked against user_roles.", 12, 0xFF9FB3C8.toInt(), false)
    }

    private fun verifyOwner(base: String, key: String, token: String, userId: String) {
        val endpoint = base + "/rest/v1/user_roles?select=role&user_id=eq." + Uri.encode(userId) + "&role=eq.owner"
        val result = request(endpoint, key, token, null)
        if (result.optJSONArray("data")?.length() == 0 || result.optJSONArray("data") == null)
            throw Exception("This account does not have the owner role.")
    }

    private fun request(url: String, key: String, token: String?, body: JSONObject?): JSONObject {
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = if (body == null) "GET" else "POST"
        c.connectTimeout = 15000; c.readTimeout = 15000
        c.setRequestProperty("apikey", key); c.setRequestProperty("Accept", "application/json")
        if (token != null) c.setRequestProperty("Authorization", "Bearer " + token)
        if (body != null) {
            c.doOutput = true; c.setRequestProperty("Content-Type", "application/json")
            OutputStreamWriter(c.outputStream, Charsets.UTF_8).use { it.write(body.toString()) }
        }
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val text = stream.bufferedReader().use { it.readText() }
        if (code !in 200..299) {
            val error = try { JSONObject(text).optString("msg", JSONObject(text).optString("message", "Supabase request failed (" + code + ").")) } catch (_: Exception) { "Supabase request failed (" + code + ")." }
            throw Exception(error)
        }
        return if (text.trim().startsWith("[")) JSONObject().put("data", org.json.JSONArray(text)) else JSONObject(text)
    }

    private fun showBiometricSetup() {
        val available = BiometricManager.from(this).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        if (available != BiometricManager.BIOMETRIC_SUCCESS) { showDashboard(); return }
        BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { showDashboard() }
        }).authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("Protect Admin Access")
            .setSubtitle("Confirm your fingerprint or device screen lock")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL).build())
    }

    private fun unlockBiometric() {
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { refreshSession() }
            override fun onAuthenticationError(code: Int, message: CharSequence) { toast(message.toString()) }
        })
        prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("BABA'S CYBER CAFE ADMIN")
            .setSubtitle("Authenticate to unlock your saved admin session")
            .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL).build())
    }

    private fun refreshSession() {
        val base = prefs.getString("url", "") ?: ""
        val key = prefs.getString("anon", "") ?: ""
        val refresh = secure.getString("refresh_token", null) ?: run { showEntry(); return }
        setBusy(true)
        io.execute {
            try {
                val json = request(base + "/auth/v1/token?grant_type=refresh_token", key, null, JSONObject().put("refresh_token", refresh))
                verifyOwner(base, key, json.getString("access_token"), json.getJSONObject("user").getString("id"))
                secure.edit().putString("refresh_token", json.getString("refresh_token")).apply()
                runOnUiThread { setBusy(false); showDashboard() }
            } catch (e: Exception) {
                secure.edit().remove("refresh_token").apply()
                runOnUiThread { setBusy(false); toast("Session expired. Sign in again."); showEntry() }
            }
        }
    }

    private fun showDashboard() {
        baseLayout("Admin Dashboard")
        label("Authenticated owner session", 13, cyan, true)
        label("Choose a module below. The existing website portal may ask you to sign in separately; its own server-side authorization remains in force.", 14, Color.LTGRAY, false)
        val links = listOf(
            "Main Admin Portal" to "https://babacybercafe.in/admin/login",
            "Instant API Operations" to "https://babacybercafe.in/admin/instant-api",
            "API Operations Centre" to "https://babacybercafe.in/admin/api-instant-services",
            "Payment Management" to "https://babacybercafe.in/admin/payments",
            "Insurance Admin" to "https://babacybercafe.in/insurance/admin",
            "Grievance Admin" to "https://babacybercafe.in/grievance/admin"
        )
        links.forEach { (name, url) -> button(name) { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
        button("LOCK APP") { showEntry() }
        button("SIGN OUT") { secure.edit().clear().apply(); showEntry() }
        label("This app does not modify website settings, payments, refunds, provider credentials or production data.", 12, 0xFF9FB3C8.toInt(), false)
    }

    private fun setBusy(busy: Boolean) { runOnUiThread { root.isEnabled = !busy; if (busy) toast("Securely connecting…") } }
    private fun toast(message: String) { Toast.makeText(this, message, Toast.LENGTH_LONG).show() }
    override fun onDestroy() { super.onDestroy(); io.shutdown() }
}
