package com.example.ui.components

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.viewmodel.WorldJsCommand
import com.example.viewmodel.WorldViewModel
import java.io.IOException
import kotlinx.coroutines.flow.collectLatest
import org.json.JSONObject

private const val ASSET_HOST = "appassets.androidplatform.net"
private const val ASSET_PREFIX = "/assets/"
private const val WORLD_ENTRY_URL = "https://$ASSET_HOST${ASSET_PREFIX}world/index.html"

private class WorldBridge(
    private val viewModel: WorldViewModel
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onWorldReady() {
        mainHandler.post { viewModel.onWorldReady() }
    }

    @JavascriptInterface
    fun onModelProgress(
        loadedCount: Int,
        totalCount: Int,
        modelId: String,
        status: String,
        animationsJson: String
    ) {
        mainHandler.post {
            viewModel.onModelProgress(loadedCount, totalCount, modelId, status, animationsJson)
        }
    }

    @JavascriptInterface
    fun onFocusChanged(entityId: String, currentAnimation: String, isRoaming: Boolean) {
        mainHandler.post {
            viewModel.onFocusChangedFromWeb(entityId, currentAnimation, isRoaming)
        }
    }

    @JavascriptInterface
    fun onWebError(message: String) {
        mainHandler.post { viewModel.onWebError(message) }
    }
}

private fun mimeTypeForPath(path: String): String = when {
    path.endsWith(".html", ignoreCase = true) -> "text/html"
    path.endsWith(".js", ignoreCase = true) -> "application/javascript"
    path.endsWith(".mjs", ignoreCase = true) -> "application/javascript"
    path.endsWith(".css", ignoreCase = true) -> "text/css"
    path.endsWith(".glb", ignoreCase = true) -> "model/gltf-binary"
    path.endsWith(".gltf", ignoreCase = true) -> "model/gltf+json"
    path.endsWith(".json", ignoreCase = true) -> "application/json"
    path.endsWith(".png", ignoreCase = true) -> "image/png"
    path.endsWith(".jpg", ignoreCase = true) || path.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
    path.endsWith(".wasm", ignoreCase = true) -> "application/wasm"
    else -> "application/octet-stream"
}

private fun buildLocalAssetResponse(context: Context, assetPath: String): WebResourceResponse? {
    val safePath = assetPath.removePrefix("/").replace("..", "")
    return try {
        val stream = context.assets.open(safePath)
        val mime = mimeTypeForPath(safePath)
        val encoding = if (mime.startsWith("text/") || mime == "application/javascript" || mime == "application/json") {
            "UTF-8"
        } else {
            null
        }
        val headers = mapOf(
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "public, max-age=31536000"
        )
        WebResourceResponse(mime, encoding, 200, "OK", headers, stream)
    } catch (_: IOException) {
        null
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun DinoWebView(
    viewModel: WorldViewModel,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val webView = remember(context) {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B0E14"))
            setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null)
            overScrollMode = WebView.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = false
                allowContentAccess = false
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
            }

            addJavascriptInterface(WorldBridge(viewModel), "AndroidBridge")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host == ASSET_HOST && uri.path?.startsWith(ASSET_PREFIX) == true) {
                        val rel = uri.path!!.removePrefix(ASSET_PREFIX)
                        return buildLocalAssetResponse(context, rel)
                    }
                    return super.shouldInterceptRequest(view, request)
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                    if (consoleMessage != null && consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        android.util.Log.e("DinoWebView", "${consoleMessage.message()} (${consoleMessage.lineNumber()})")
                    }
                    return true
                }
            }

            loadUrl(WORLD_ENTRY_URL)
        }
    }

    LaunchedEffect(webView) {
        viewModel.jsCommands.collectLatest { cmd ->
            val script = when (cmd) {
                is WorldJsCommand.FocusEntity ->
                    "window.DinoWorld && window.DinoWorld.focusEntity(${JSONObject.quote(cmd.entityId)});"
                is WorldJsCommand.PlayAnimation ->
                    "window.DinoWorld && window.DinoWorld.playAnimation(${JSONObject.quote(cmd.entityId)}, ${JSONObject.quote(cmd.clipName)});"
                is WorldJsCommand.SetRoaming ->
                    "window.DinoWorld && window.DinoWorld.setEntityRoaming(${JSONObject.quote(cmd.entityId)}, ${cmd.roaming});"
                is WorldJsCommand.SetPaused ->
                    "window.DinoWorld && window.DinoWorld.setPaused(${cmd.paused});"
                is WorldJsCommand.SetSpeed ->
                    "window.DinoWorld && window.DinoWorld.setSpeed(${cmd.speed});"
                is WorldJsCommand.SetAtmosphere ->
                    "window.DinoWorld && window.DinoWorld.setAtmosphere(${JSONObject.quote(cmd.presetId)});"
                is WorldJsCommand.SetAutoTour ->
                    "window.DinoWorld && window.DinoWorld.setAutoTour(${cmd.enabled});"
                is WorldJsCommand.SetAudioEnabled ->
                    "window.DinoWorld && window.DinoWorld.setAudioEnabled(${cmd.enabled});"
                is WorldJsCommand.SetHdMode ->
                    "window.DinoWorld && window.DinoWorld.setHdMode(${cmd.enabled});"
                WorldJsCommand.TriggerRoar ->
                    "window.DinoWorld && window.DinoWorld.triggerRoar();"
                is WorldJsCommand.JoystickMove ->
                    "window.DinoWorld && window.DinoWorld.setJoystickInput(${cmd.dx}, ${cmd.dy});"
                WorldJsCommand.RetryFailedModels ->
                    "window.DinoWorld && window.DinoWorld.retryFailedModels();"
            }
            webView.evaluateJavascript(script, null)
        }
    }

    DisposableEffect(lifecycleOwner, webView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> {
                    webView.onResume()
                    webView.evaluateJavascript("window.DinoWorld && window.DinoWorld.setRenderActive && window.DinoWorld.setRenderActive(true);", null)
                }
                Lifecycle.Event.ON_PAUSE -> {
                    webView.evaluateJavascript("window.DinoWorld && window.DinoWorld.setRenderActive && window.DinoWorld.setRenderActive(false);", null)
                    webView.onPause()
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            webView.removeJavascriptInterface("AndroidBridge")
            webView.destroy()
        }
    }

    AndroidView(
        factory = { webView },
        modifier = modifier
    )
}
