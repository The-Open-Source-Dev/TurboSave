package com.turbosave.videodownloader

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.MediaPlayer
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.OpenableColumns
import android.widget.Toast

internal fun Intent.audioTracks(): List<Uri> {
    @Suppress("DEPRECATION")
    return getParcelableArrayListExtra<Uri>(AudioPlaybackService.TRACKS).orEmpty()
        .take(100).filter { it.scheme == "content" }
}

class AudioPlaybackService : Service() {
    private val binder = PlaybackBinder()
    private lateinit var session: MediaSession
    private lateinit var notifications: NotificationManager
    private lateinit var audio: AudioManager
    private val handler = Handler(Looper.getMainLooper())
    private val expirePause = Runnable { stopPlayback() }
    private var player: MediaPlayer? = null
    private var queue = emptyList<Uri>()
    private var index = 0
    private var prepared = false
    private var foreground = false
    private var delayedPlay = false
    private val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()
    private val focusChange = AudioManager.OnAudioFocusChangeListener { change ->
        if (change < 0) pause()
    }
    private val focusRequest by lazy {
        AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes)
            .setOnAudioFocusChangeListener(focusChange)
            .setWillPauseWhenDucked(true)
            .build()
    }
    private val unplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) pause()
        }
    }

    var title = ""
        private set
    val hasTrack: Boolean get() = queue.isNotEmpty()
    val playing: Boolean get() = prepared && player?.isPlaying == true
    val position: Int get() = if (prepared) player?.currentPosition ?: 0 else 0
    val duration: Int get() = if (prepared) player?.duration?.coerceAtLeast(0) ?: 0 else 0
    val hasPrevious: Boolean get() = hasTrack && index > 0
    val hasNext: Boolean get() = hasTrack && index < queue.lastIndex
    val queuePosition: String get() = if (hasTrack) "${index + 1} of ${queue.size}" else ""

    inner class PlaybackBinder : Binder() {
        val service: AudioPlaybackService get() = this@AudioPlaybackService
    }

    override fun onBind(intent: Intent) = binder

    override fun onCreate() {
        super.onCreate()
        notifications = getSystemService(NotificationManager::class.java)
        audio = getSystemService(AudioManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            notifications.createNotificationChannel(
                NotificationChannel(CHANNEL, "Audio playback", NotificationManager.IMPORTANCE_LOW),
            )
        }
        val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplugged, filter, RECEIVER_NOT_EXPORTED)
        else {
            @Suppress("DEPRECATION")
            registerReceiver(unplugged, filter)
        }
        session = MediaSession(this, "TurboSave audio").apply {
            setSessionActivity(openPlayer())
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() = play()
                override fun onPause() = pause()
                override fun onStop() = stopPlayback()
                override fun onSeekTo(pos: Long) = seek(pos.coerceIn(0L, duration.toLong()).toInt())
                override fun onSkipToNext() = next()
                override fun onSkipToPrevious() = previous()
            })
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            LOAD -> {
                val tracks = intent.audioTracks()
                if (tracks.isEmpty()) stopPlayback() else {
                    queue = tracks
                    session.isActive = true
                    load(0)
                }
            }
            PLAY -> play()
            PAUSE -> pause()
            STOP -> stopPlayback()
            NEXT -> next()
            PREVIOUS -> previous()
            else -> if (!hasTrack) stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun load(trackIndex: Int) {
        handler.removeCallbacks(expirePause)
        releasePlayer()
        index = trackIndex
        val uri = queue[index]
        title = "Saved audio"
        delayedPlay = true
        val media = MediaPlayer()
        player = media
        try {
            promote()
            title = runCatching {
                contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { if (it.moveToFirst()) it.getString(0) else null }
            }.getOrNull()?.ifBlank { null } ?: "Saved audio"
            session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title).build())
            media.setAudioAttributes(attributes)
            media.setWakeMode(applicationContext, PowerManager.PARTIAL_WAKE_LOCK)
            media.setDataSource(this, uri)
            media.setOnPreparedListener {
                if (player !== it) return@setOnPreparedListener
                prepared = true
                session.setMetadata(MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, duration.toLong())
                    .build())
                if (delayedPlay) play() else publish(PlaybackState.STATE_PAUSED)
            }
            media.setOnCompletionListener {
                if (player === it) {
                    if (hasNext) next() else stopPlayback()
                }
            }
            media.setOnErrorListener { failed, _, _ ->
                if (player === failed) cannotPlay()
                true
            }
            media.prepareAsync()
            publish(PlaybackState.STATE_BUFFERING)
        } catch (_: Exception) {
            cannotPlay()
        }
    }

    private fun cannotPlay() {
        Toast.makeText(this, "This audio file could not be played.", Toast.LENGTH_SHORT).show()
        val failedIndex = index
        val failedQueue = queue
        releasePlayer()
        handler.post {
            if (queue === failedQueue && index == failedIndex && player == null) {
                if (hasNext) next() else stopPlayback()
            }
        }
    }

    fun next(): Unit { if (hasNext) load(index + 1) }
    fun previous(): Unit { if (hasPrevious) load(index - 1) }

    fun play() {
        if (!hasTrack) return
        delayedPlay = true
        if (!prepared) return
        handler.removeCallbacks(expirePause)
        try {
            promote()
            val granted = if (Build.VERSION.SDK_INT >= 26) audio.requestAudioFocus(focusRequest)
            else {
                @Suppress("DEPRECATION")
                audio.requestAudioFocus(focusChange, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
            }
            if (granted != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                pause()
                return
            }
            player?.start()
            publish(PlaybackState.STATE_PLAYING)
        } catch (_: Exception) {
            cannotPlay()
        }
    }

    fun pause() {
        if (!hasTrack) return
        delayedPlay = false
        if (playing) player?.pause()
        abandonFocus()
        if (foreground) stopForeground(STOP_FOREGROUND_DETACH)
        foreground = false
        publish(PlaybackState.STATE_PAUSED)
        handler.removeCallbacks(expirePause)
        handler.postDelayed(expirePause, 5 * 60_000L)
    }

    fun seek(to: Int) {
        if (!prepared) return
        player?.seekTo(to.coerceIn(0, duration))
        publish(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, to)
    }

    private fun abandonFocus() {
        if (Build.VERSION.SDK_INT >= 26) audio.abandonAudioFocusRequest(focusRequest)
        else {
            @Suppress("DEPRECATION")
            audio.abandonAudioFocus(focusChange)
        }
    }

    private fun promote() {
        if (!foreground) {
            startForeground(NOTIFICATION, notification(playing))
            foreground = true
        }
    }

    private fun publish(state: Int, at: Int = position) {
        var actions = PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_PLAY or
            PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_STOP or PlaybackState.ACTION_SEEK_TO
        if (hasPrevious) actions = actions or PlaybackState.ACTION_SKIP_TO_PREVIOUS
        if (hasNext) actions = actions or PlaybackState.ACTION_SKIP_TO_NEXT
        session.setPlaybackState(PlaybackState.Builder().setActions(actions)
            .setState(state, at.toLong(), if (state == PlaybackState.STATE_PLAYING) 1f else 0f).build())
        notifications.notify(NOTIFICATION, notification(state == PlaybackState.STATE_PLAYING))
    }

    private fun notification(playing: Boolean): Notification {
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL)
        else Notification.Builder(this)
        val compact = mutableListOf<Int>()
        if (hasPrevious) {
            compact.add(compact.size)
            builder.addAction(action(android.R.drawable.ic_media_previous, "Previous", PREVIOUS))
        }
        compact.add(compact.size)
        builder.addAction(if (playing) action(android.R.drawable.ic_media_pause, "Pause", PAUSE)
            else action(android.R.drawable.ic_media_play, "Play", PLAY))
        if (hasNext) {
            compact.add(compact.size)
            builder.addAction(action(android.R.drawable.ic_media_next, "Next", NEXT))
        }
        builder.addAction(action(android.R.drawable.ic_menu_close_clear_cancel, "Stop", STOP))
        return builder
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(title.ifBlank { "TurboSave audio" })
            .setContentText(queuePosition)
            .setContentIntent(openPlayer())
            .setDeleteIntent(command(STOP))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken)
                .setShowActionsInCompactView(*compact.toIntArray()))
            .build()
    }

    private fun openPlayer() = PendingIntent.getActivity(
        this, 0, AudioPlaybackActivity.intent(this),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun command(name: String) = PendingIntent.getService(
        this, 0, Intent(this, AudioPlaybackService::class.java).setAction(name),
        PendingIntent.FLAG_IMMUTABLE,
    )

    private fun action(icon: Int, label: String, name: String) =
        Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon),
            label, command(name)).build()

    private fun releasePlayer() {
        prepared = false
        player?.release()
        player = null
    }

    fun stopPlayback() {
        handler.removeCallbacksAndMessages(null)
        releasePlayer()
        abandonFocus()
        queue = emptyList()
        title = ""
        session.isActive = false
        stopForeground(STOP_FOREGROUND_REMOVE)
        foreground = false
        notifications.cancel(NOTIFICATION)
        stopSelf()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        releasePlayer()
        abandonFocus()
        unregisterReceiver(unplugged)
        session.release()
        notifications.cancel(NOTIFICATION)
        super.onDestroy()
    }

    companion object {
        internal const val TRACKS = "audioTracks"
        internal const val LOAD = "load"
        private const val PLAY = "play"
        private const val PAUSE = "pause"
        private const val STOP = "stop"
        private const val NEXT = "next"
        private const val PREVIOUS = "previous"
        private const val CHANNEL = "turbosave_audio"
        private const val NOTIFICATION = 37
    }
}
