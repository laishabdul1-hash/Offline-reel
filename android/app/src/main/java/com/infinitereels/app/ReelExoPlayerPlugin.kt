package com.infinitereels.app

import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * Capacitor bridge plugin wrapping Android Media3 ExoPlayer for hardware-accelerated
 * vertical Shorts playback from local files or authorized streams.
 */
@CapacitorPlugin(name = "ReelExoPlayer")
class ReelExoPlayerPlugin : Plugin() {
    private var player: ExoPlayer? = null

    @PluginMethod
    fun prepareAndPlay(call: PluginCall) {
        val source = call.getString("source") ?: run {
            call.reject("Missing video source")
            return
        }
        val localPath = call.getString("localPath")

        bridge.executeOnMainThread {
            val exo = player ?: ExoPlayer.Builder(context).build().also { created ->
                created.repeatMode = Player.REPEAT_MODE_ONE
                player = created
            }

            val mediaUri = if (!localPath.isNullOrBlank() && File(localPath).exists()) {
                Uri.fromFile(File(localPath))
            } else {
                Uri.parse(source)
            }

            exo.setMediaItem(MediaItem.fromUri(mediaUri))
            exo.prepare()
            exo.playWhenReady = true
            call.resolve(JSObject().put("playing", true).put("offline", !localPath.isNullOrBlank()))
        }
    }

    @PluginMethod
    fun releasePlayer(call: PluginCall) {
        bridge.executeOnMainThread {
            player?.release()
            player = null
            call.resolve()
        }
    }
}
