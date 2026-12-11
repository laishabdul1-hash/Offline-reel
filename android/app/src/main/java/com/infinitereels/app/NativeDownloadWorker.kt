package com.infinitereels.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Native Android WorkManager resumable video downloader with foreground service
 * notification, HTTP Range resume, and SHA-256 verification.
 */
class NativeDownloadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        const val KEY_URL = "download_url"
        const val KEY_VIDEO_ID = "video_id"
        const val KEY_TITLE = "video_title"
        const val KEY_EXPECTED_SHA256 = "expected_sha256"
        const val CHANNEL_ID = "infinite_reels_downloads"
        const val NOTIFICATION_ID = 4091
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val rawUrl = inputData.getString(KEY_URL) ?: return@withContext Result.failure()
        val videoId = inputData.getString(KEY_VIDEO_ID) ?: return@withContext Result.failure()
        val title = inputData.getString(KEY_TITLE) ?: "Downloading Reel"
        val expectedSha = inputData.getString(KEY_EXPECTED_SHA256)

        ensureNotificationChannel()
        setForeground(createForegroundInfo(title, 0))

        val outDir = File(applicationContext.filesDir, "offline_reels").apply { mkdirs() }
        val partFile = File(outDir, "$videoId.mp4.part")
        val finalFile = File(outDir, "$videoId.mp4")

        val existingBytes = if (partFile.exists()) partFile.length() else 0L
        val connection = (URL(rawUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 30_000
            if (existingBytes > 0) {
                setRequestProperty("Range", "bytes=$existingBytes-")
            }
        }

        try {
            val code = connection.responseCode
            if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                return@withContext if (code in 500..599) Result.retry() else Result.failure()
            }

            val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0)
            val contentLength = connection.contentLengthLong.coerceAtLeast(0L)
            val totalBytes = if (appendMode) existingBytes + contentLength else contentLength

            RandomAccessFile(partFile, "rw").use { raf ->
                if (appendMode) raf.seek(existingBytes) else raf.setLength(0L)
                var downloaded = if (appendMode) existingBytes else 0L
                val buffer = ByteArray(64 * 1024)
                var lastNotifyMs = 0L

                connection.inputStream.use { input ->
                    while (!isStopped) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        raf.write(buffer, 0, read)
                        downloaded += read

                        val now = System.currentTimeMillis()
                        if (now - lastNotifyMs > 400L && totalBytes > 0) {
                            lastNotifyMs = now
                            val pct = ((downloaded * 100) / totalBytes).toInt().coerceIn(0, 100)
                            setProgress(workDataOf("bytes" to downloaded, "total" to totalBytes, "percent" to pct))
                            setForeground(createForegroundInfo(title, pct))
                        }
                    }
                }
            }

            if (isStopped) return@withContext Result.retry()

            if (!expectedSha.isNullOrBlank()) {
                val actualSha = computeSha256(partFile)
                if (!actualSha.equals(expectedSha, ignoreCase = true)) {
                    partFile.delete()
                    return@withContext Result.failure()
                }
            }

            if (finalFile.exists()) finalFile.delete()
            partFile.renameTo(finalFile)

            Result.success(workDataOf("local_path" to finalFile.absolutePath))
        } catch (ex: Exception) {
            Result.retry()
        } finally {
            connection.disconnect()
        }
    }

    private fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { stream ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = stream.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(
                CHANNEL_ID,
                "Infinite Reels Offline Downloads",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(ch)
        }
    }

    private fun createForegroundInfo(title: String, percent: Int): ForegroundInfo {
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText("Saving offline · $percent%")
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setProgress(100, percent, percent == 0)
            .setOngoing(true)
            .build()

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }
}
