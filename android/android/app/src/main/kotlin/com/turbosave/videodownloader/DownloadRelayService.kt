package com.turbosave.videodownloader

import android.app.DownloadManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.KeyStore
import java.util.UUID
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** DownloadManager only sees authenticated loopback URLs. Remote TLS remains app-controlled. */
class DownloadRelayService : JobService() {
    private val prefs by lazy { getSharedPreferences("download_relay_v1", MODE_PRIVATE) }
    private val routes = JSONObject()
    private val clients = ConcurrentHashMap.newKeySet<Socket>()
    private var workers = ThreadPoolExecutor(0, 40, 20, TimeUnit.SECONDS, SynchronousQueue<Runnable>())
    private var monitor = Executors.newSingleThreadScheduledExecutor()
    private var listener: ServerSocket? = null
    private var stopping = false
    private var idleSince = System.currentTimeMillis()
    private lateinit var rules: LinkRules
    private var job: JobParameters? = null
    private var sessionFuture: CompletableFuture<DownloadRelayService>? = null
    private val adaptive by lazy { AdaptiveTransfers(applicationContext, getSystemService(DOWNLOAD_SERVICE) as DownloadManager) }
    private val clipWorker = java.util.concurrent.Semaphore(1)

    private fun startRelay(parameters: JobParameters? = null) {
        if (listener?.isClosed == false) return
        stopping = false
        job = parameters
        if (workers.isShutdown) workers = ThreadPoolExecutor(0, 40, 20, TimeUnit.SECONDS, SynchronousQueue<Runnable>())
        if (monitor.isShutdown) monitor = Executors.newSingleThreadScheduledExecutor()
        try {
            val notifications = getSystemService(NotificationManager::class.java)
            val channel = "verified_downloads"
            if (Build.VERSION.SDK_INT >= 26) notifications.createNotificationChannel(
                NotificationChannel(channel, "Downloads", NotificationManager.IMPORTANCE_LOW))
            val launch = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val notification = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else Notification.Builder(this))
                .setContentTitle("TurboSave downloads")
                .setContentText("Keeping download connections secure")
                .setSmallIcon(android.R.drawable.stat_sys_download).setContentIntent(launch).setOngoing(true).build()
            if (parameters != null && Build.VERSION.SDK_INT >= 34)
                setNotification(parameters, 4401, notification, JOB_END_NOTIFICATION_POLICY_REMOVE)
            else startForeground(4401, notification)
            val blocked = assets.open("restricted_hosts.json").bufferedReader().use { JSONArray(it.readText()) }
            rules = LinkRules(BuildConfig.RESTRICTED_SOURCES, (0 until blocked.length()).map { blocked.getString(it) }.toSet())
            val saved = prefs.getString("routes", null)?.let { JSONObject(crypt(it, false)) } ?: JSONObject()
            for (token in routes.keys().asSequence().toList()) routes.remove(token)
            for (token in saved.keys()) routes.put(token, saved.getJSONObject(token))
            cacheDir.listFiles()?.filter { it.name.matches(Regex("turbosave-clip-[0-9a-f-]{36}-[0-9]+\\.part")) }
                ?.forEach { it.delete() }
            recoverUnattached()
            listener = ServerSocket().apply {
                reuseAddress = false
                bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), if (routes.length() > 0) prefs.getInt("port", 0) else 0), 8)
            }
            check(prefs.edit().putInt("port", listener!!.localPort).commit()) { "Could not save transfer port." }
            synchronized(guard) {
                if (ready == null) ready = CompletableFuture()
                sessionFuture = ready
                ready!!.complete(this)
            }
            Thread({ acceptClients() }, "TurboSave-download-relay").apply { isDaemon = true }.start()
            monitor.scheduleWithFixedDelay({ collectFinished() }, 10, 10, TimeUnit.SECONDS)
        } catch (error: Exception) {
            stopping = true
            synchronized(guard) {
                sessionFuture = ready
                ready?.completeExceptionally(IllegalStateException("Could not start secure downloads.", error))
            }
            finishRelay()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (Build.VERSION.SDK_INT < 34) startRelay()
        return if (stopping) START_NOT_STICKY else START_STICKY
    }

    override fun onStartJob(params: JobParameters): Boolean {
        startRelay(params)
        return !stopping
    }

    override fun onStopJob(params: JobParameters): Boolean {
        closeRelay()
        return prefs.getInt("route_count", 0) > 0
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("TurboSaveDownloadRelay", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("TurboSaveDownloadRelay", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    private fun crypt(value: String, encrypt: Boolean): String {
        require(value.length <= 2_000_000) { "Transfer registry is too large." }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        if (encrypt) {
            cipher.init(Cipher.ENCRYPT_MODE, key())
            return Base64.encodeToString(cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        }
        val bytes = Base64.decode(value, Base64.NO_WRAP)
        require(bytes.size > 28) { "Invalid transfer registry." }
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        return cipher.doFinal(bytes.copyOfRange(12, bytes.size)).toString(Charsets.UTF_8)
    }

    @Synchronized private fun persist() {
        check(prefs.edit().putString("routes", crypt(routes.toString(), true)).putInt("route_count", routes.length()).commit()) { "Could not save secure transfer." }
    }

    @Synchronized private fun register(url: String, headers: Map<String, String>, wifiOnly: Boolean, primary: Boolean, clip: VideoClip?): Uri {
        check(!stopping && listener?.isClosed == false) { "Secure downloads are restarting. Try again." }
        require(routes.length() < 240) { "Too many queued transfers." }
        val token = UUID.randomUUID().toString()
        routes.put(token, JSONObject().put("url", url).put("headers", JSONObject(headers))
            .put("wifi", wifiOnly).put("primary", primary).put("created", System.currentTimeMillis()).put("id", -1))
        if (clip != null) routes.getJSONObject(token).put("clipStart", clip.startMs).put("clipEnd", clip.endMs).put("clipMode", clip.mode)
        try { persist() } catch (e: Exception) { routes.remove(token); throw e }
        idleSince = System.currentTimeMillis()
        return Uri.parse("http://127.0.0.1:${listener!!.localPort}/$token")
    }

    @Synchronized private fun attach(uri: Uri, id: Long) {
        val token = uri.lastPathSegment ?: error("Missing transfer route.")
        val route = routes.getJSONObject(token)
        route.put("id", id)
        persist()
    }

    private fun acceptClients() {
        while (listener?.isClosed == false) {
            val socket = try { listener!!.accept() } catch (_: Exception) { break }
            clients.add(socket)
            try { workers.execute { try { socket.use { serve(it) } } finally { clients.remove(socket) } } }
            catch (_: java.util.concurrent.RejectedExecutionException) { clients.remove(socket); socket.close() }
        }
    }

    private fun wifiAvailable(): Boolean {
        val manager = getSystemService(ConnectivityManager::class.java)
        return manager.getNetworkCapabilities(manager.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }

    private fun serve(client: Socket) {
        var sentHeaders = false
        val requestAlarm = NetworkBudget(15_000).closeAtDeadline(client)
        try {
            client.soTimeout = 15000
            val request = client.getInputStream().bufferedReader(Charsets.US_ASCII)
            val first = readRequestLine(request).split(' ')
            require(first.size == 3 && first[0] == "GET" && first[2] in setOf("HTTP/1.0", "HTTP/1.1"))
            require(first[1].matches(Regex("/[0-9a-f-]{36}")))
            val token = first[1].drop(1)
            val route = synchronized(this) { routes.optJSONObject(token)?.let { JSONObject(it.toString()) } }
                ?: error("Unknown transfer.")
            var count = 0
            val incoming = mutableMapOf<String, String>()
            while (true) {
                val line = readRequestLine(request)
                if (line.isEmpty()) break
                require(++count <= 32 && ':' in line)
                val name = line.substringBefore(':').lowercase()
                require(name !in incoming)
                incoming[name] = line.substringAfter(':').trim()
            }
            require(incoming["host"] == "127.0.0.1:${listener!!.localPort}")
            requestAlarm.close()
            val headers = mutableMapOf<String, String>()
            val savedHeaders = route.getJSONObject("headers")
            for (name in savedHeaders.keys()) headers[name] = savedHeaders.getString(name)
            val range = incoming["range"]
            require(range == null || range.matches(Regex("bytes=[0-9]{1,18}-")))
            if (range != null) headers["Range"] = range
            for (name in listOf("if-match", "if-range")) incoming[name]?.let { headers[name] = it }
            val wifi = route.getBoolean("wifi")
            check(!wifi || wifiAvailable()) { "Waiting for Wi-Fi." }
            if (route.has("clipStart")) {
                serveClip(client, token, route, headers, range) { sentHeaders = true }
                return
            }
            val budget = NetworkBudget(6 * 60 * 60 * 1000L)
            budget.closeAtDeadline(client).use {
                followPublicHttp(route.getString("url"), rules, headers, budget).use { response ->
                    require(response.status in setOf(200, 206)) { "Media is unavailable." }
                    val mime = response.headers["content-type"].orEmpty().substringBefore(';').lowercase()
                    require(isDownloadableMime(mime)) { "The source did not return media." }
                    require(response.headers["content-encoding"].let { it == null || it == "identity" })
                    if (range != null && range != "bytes=0-") {
                        require(response.status == 206 && response.headers["content-range"]?.startsWith("bytes ${range.removePrefix("bytes=").removeSuffix("-")}-") == true)
                    }
                    val prefix = response.body.readPrefix(512)
                    if (range == null || range == "bytes=0-") require(hasMediaSignature(prefix))
                    val output = client.getOutputStream()
                    val chunked = response.headers["content-length"] == null
                    val head = buildString {
                        append("HTTP/1.1 ${response.status} OK\r\nConnection: close\r\n")
                        if (chunked) append("Transfer-Encoding: chunked\r\n")
                        for (name in listOf("content-type", "content-length", "content-range", "etag", "last-modified", "accept-ranges"))
                            response.headers[name]?.let { append("$name: $it\r\n") }
                        append("\r\n")
                    }
                    output.write(head.toByteArray(Charsets.US_ASCII))
                    sentHeaders = true
                    writeRelayBody(response.body, output, prefix, chunked) {
                        check(!wifi || wifiAvailable()) { "Waiting for Wi-Fi." }
                    }
                }
            }
        } catch (_: Exception) {
            if (!sentHeaders) try { client.getOutputStream().write("HTTP/1.1 503 Service Unavailable\r\nRetry-After: 10\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray()) } catch (_: Exception) { }
        } finally { requestAlarm.close() }
    }

    private fun clipFile(token: String): File = File(cacheDir, "turbosave-clip-$token.mp4")

    private fun serveClip(client: Socket, token: String, route: JSONObject, headers: Map<String, String>,
                          resume: String?, onHeaders: () -> Unit) {
        val file = clipFile(token)
        var lastCheck = -500L
        fun checkActive() {
            val now = android.os.SystemClock.elapsedRealtime()
            if (now - lastCheck < 500) return
            lastCheck = now
            check(!stopping && (!route.getBoolean("wifi") || wifiAvailable())) { "Clip interrupted." }
            val id = synchronized(this) { routes.optJSONObject(token)?.optLong("id", -1) ?: error("Clip removed.") }
            if (id > 0) {
                val downloads = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
                downloads.query(DownloadManager.Query().setFilterById(id)).use { check(it.moveToFirst()) { "Clip cancelled." } }
            }
        }
        if (!file.isFile) {
            require(resume == null || resume == "bytes=0-") { "The prepared clip was removed. Retry the clip from Activity." }
            check(clipWorker.tryAcquire()) { "Another clip is being prepared." }
            try {
                if (!file.isFile) prepareClip(token, file, route, headers, ::checkActive)
            } finally {
                clipWorker.release()
            }
        }
        checkActive()
        // Publish the prepared file before writing to this client. DownloadManager can reconnect
        // if it closed the socket while a slow clip was being encoded.
        val budget = ClipPhase.TRANSFER.budget()
        budget.closeAtDeadline(client).use {
            RandomAccessFile(file, "r").use { input ->
                val length = input.length()
                val offset = resume?.removePrefix("bytes=")?.removeSuffix("-")?.toLongOrNull() ?: 0L
                require(offset in 0 until length)
                input.seek(offset)
                val output = client.getOutputStream()
                val rangeHeader = if (resume != null) "Content-Range: bytes $offset-${length - 1}/$length\r\n" else ""
                output.write(("HTTP/1.1 ${if (resume == null) "200" else "206"} OK\r\nContent-Type: video/mp4\r\n" +
                    "Content-Length: ${length - offset}\r\nAccept-Ranges: bytes\r\n${rangeHeader}Connection: close\r\n\r\n").toByteArray(Charsets.US_ASCII))
                onHeaders()
                val buffer = ByteArray(65536)
                while (true) {
                    budget.check()
                    checkActive()
                    val bytes = input.read(buffer)
                    if (bytes < 0) break
                    output.write(buffer, 0, bytes)
                }
            }
        }
    }

    private fun prepareClip(token: String, file: File, route: JSONObject, headers: Map<String, String>, checkActive: () -> Unit) {
        val scratch = File.createTempFile("turbosave-clip-$token-", ".part", cacheDir)
        try {
            checkActive()
            val range = VideoClip(route.getLong("clipStart"), route.getLong("clipEnd"), route.optString("clipMode", "fast"))
            val keyframeUs = writeVideoClip(scratch, route.getString("url"), rules,
                headers.filterKeys { it.lowercase() !in setOf("range", "if-range", "if-match") },
                range, ClipPhase.SOURCE.budget(), checkActive)
            if (range.mode == "accurate") {
                val adjusted = File.createTempFile("turbosave-clip-$token-", ".part", cacheDir)
                try {
                    val budget = ClipPhase.ENCODE.budget()
                    writeAccurateClip(applicationContext, scratch, adjusted,
                        (range.startMs - keyframeUs / 1000).coerceAtLeast(0), range.endMs - range.startMs) {
                        budget.check()
                        checkActive()
                    }
                    publishClip(token, adjusted, file)
                } finally { adjusted.delete() }
            } else publishClip(token, scratch, file)
        } finally { scratch.delete() }
    }

    @Synchronized private fun publishClip(token: String, scratch: File, output: File) {
        check(routes.has(token) && !stopping) { "Clip interrupted." }
        check(scratch.renameTo(output)) { "Could not save the prepared clip." }
    }

    @Synchronized private fun collectFinished() {
        try {
            recoverUnattached()
            val downloads = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
            adaptive.resumePending()
            val folders = DownloadFolders(applicationContext)
            folders.pendingIds().forEach { folders.finish(it, downloads, adaptive) }
            for (token in routes.keys().asSequence().toList()) {
                val route = routes.getJSONObject(token)
                val id = route.getLong("id")
                val finished = if (id < 0) System.currentTimeMillis() - route.getLong("created") > 60_000 else {
                    downloads.query(DownloadManager.Query().setFilterById(id)).use {
                        !it.moveToFirst() || it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) in setOf(DownloadManager.STATUS_SUCCESSFUL, DownloadManager.STATUS_FAILED)
                    }
                }
                if (finished) {
                    if (route.has("clipStart")) clipFile(token).delete()
                    routes.remove(token)
                }
            }
            persist()
            if (routes.length() > 0) idleSince = System.currentTimeMillis()
            else if (System.currentTimeMillis() - idleSince > 60_000) { stopping = true; finishRelay() }
        } catch (_: Exception) { /* Keep owned routes until a later successful status query. */ }
    }

    @Synchronized private fun recoverUnattached() {
        val missing = routes.keys().asSequence().filter { routes.getJSONObject(it).optLong("id", -1) < 0 }.toSet()
        if (missing.isEmpty()) return
        val downloads = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
        downloads.query(DownloadManager.Query()).use { cursor ->
            while (cursor.moveToNext()) {
                val uri = Uri.parse(cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_URI)))
                val token = uri.lastPathSegment
                if (uri.host == "127.0.0.1" && token in missing && uri.port == prefs.getInt("port", -1)) {
                    routes.getJSONObject(token!!).put("id", cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)))
                }
            }
        }
        persist()
    }

    private fun finishRelay() {
        Handler(Looper.getMainLooper()).post {
            job?.let { jobFinished(it, false) }
            closeRelay()
            stopSelf()
        }
    }

    private fun closeRelay() {
        stopping = true
        try { listener?.close() } catch (_: Exception) { }
        clients.forEach { try { it.close() } catch (_: Exception) { } }
        workers.shutdownNow()
        monitor.shutdownNow()
        synchronized(guard) { if (ready === sessionFuture) ready = null }
    }

    override fun onDestroy() { closeRelay(); super.onDestroy() }

    companion object {
        private val guard = Any()
        private var ready: CompletableFuture<DownloadRelayService>? = null

        private fun service(context: Context): DownloadRelayService {
            val future = synchronized(guard) {
                ready ?: CompletableFuture<DownloadRelayService>().also {
                    ready = it
                    try {
                        if (Build.VERSION.SDK_INT >= 34) {
                            val scheduler = context.getSystemService(JobScheduler::class.java)
                            val info = JobInfo.Builder(4401, ComponentName(context, DownloadRelayService::class.java))
                                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setUserInitiated(true).setPersisted(true).build()
                            check(scheduler.schedule(info) == JobScheduler.RESULT_SUCCESS) { "Open TurboSave to start this download." }
                        } else {
                            val intent = Intent(context, DownloadRelayService::class.java)
                            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
                        }
                    } catch (e: Exception) { ready = null; it.completeExceptionally(e) }
                }
            }
            return future.get(8, TimeUnit.SECONDS)
        }

        internal fun register(context: Context, url: String, headers: Map<String, String>, wifiOnly: Boolean,
                              primary: Boolean = true, clip: VideoClip? = null): Uri =
            service(context).register(url, headers, wifiOnly, primary, clip)

        fun attach(context: Context, uri: Uri, id: Long) = service(context).attach(uri, id)

        fun restore(context: Context): Set<Long> {
            val prefs = context.getSharedPreferences("download_relay_v1", MODE_PRIVATE)
            if (prefs.getInt("route_count", 0) == 0) return emptySet()
            val relay = service(context)
            return synchronized(relay) {
                relay.routes.keys().asSequence().map { relay.routes.getJSONObject(it) }
                    .filter { it.optBoolean("primary", true) && it.optLong("id", -1) > 0 }
                    .map { it.getLong("id") }.toSet()
            }
        }
    }
}

internal fun readRequestLine(input: java.io.Reader): String {
    val line = StringBuilder()
    while (true) {
        val value = input.read()
        require(value >= 0 && (value == 10 || value == 13 || value in 32..126)) { "Invalid download request." }
        if (value == 10) return line.toString().removeSuffix("\r")
        require(line.length < 8192) { "Download request is too large." }
        line.append(value.toChar())
    }
}
