package com.turbosave.videodownloader

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.view.Gravity
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast

class AudioPlaybackActivity : Activity() {
    private var playback: AudioPlaybackService? = null
    private var bound = false
    private var seeking = false
    private lateinit var title: TextView
    private lateinit var status: TextView
    private lateinit var time: TextView
    private lateinit var seek: SeekBar
    private lateinit var playPause: ImageButton
    private lateinit var previous: ImageButton
    private lateinit var next: ImageButton
    private lateinit var stop: Button
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            render()
            if (bound) handler.postDelayed(this, 500)
        }
    }
    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, service: IBinder) {
            playback = (service as AudioPlaybackService.PlaybackBinder).service
            render()
        }

        override fun onServiceDisconnected(name: ComponentName) {
            playback = null
            render()
        }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        volumeControlStream = android.media.AudioManager.STREAM_MUSIC
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(24))
            addView(Button(this@AudioPlaybackActivity).apply {
                text = "Close player"
                setOnClickListener { finish() }
            })
            title = TextView(this@AudioPlaybackActivity).apply {
                textSize = 26f
                setPadding(0, dp(24), 0, dp(8))
            }.also(::addView)
            status = TextView(this@AudioPlaybackActivity).also(::addView)
            seek = SeekBar(this@AudioPlaybackActivity).apply {
                contentDescription = "Playback position"
                minimumHeight = dp(48)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onStartTrackingTouch(bar: SeekBar) { seeking = true }
                    override fun onProgressChanged(bar: SeekBar, value: Int, fromUser: Boolean) {
                        if (fromUser) updateTime(value, bar.max)
                    }
                    override fun onStopTrackingTouch(bar: SeekBar) {
                        playback?.seek(bar.progress)
                        seeking = false
                    }
                })
            }.also(::addView)
            time = TextView(this@AudioPlaybackActivity).also(::addView)
            addView(LinearLayout(this@AudioPlaybackActivity).apply {
                gravity = Gravity.CENTER
                previous = control(android.R.drawable.ic_media_previous, "Previous track") { playback?.previous() }
                    .also(::addView)
                playPause = control(android.R.drawable.ic_media_play, "Play") {
                    playback?.let { if (it.playing) it.pause() else it.play() }
                }.also(::addView)
                next = control(android.R.drawable.ic_media_next, "Next track") { playback?.next() }
                    .also(::addView)
            })
            stop = Button(this@AudioPlaybackActivity).apply {
                text = "Stop audio"
                setOnClickListener { playback?.stopPlayback(); finish() }
            }.also(::addView)
        }
        setContentView(ScrollView(this).apply { addView(content) })
        render()
        if (state == null) loadFrom(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        loadFrom(intent)
    }

    private fun loadFrom(intent: Intent) {
        val tracks = intent.audioTracks()
        if (tracks.isEmpty()) return
        val start = Intent(this, AudioPlaybackService::class.java)
            .setAction(AudioPlaybackService.LOAD)
            .putParcelableArrayListExtra(AudioPlaybackService.TRACKS, ArrayList(tracks))
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(start) else startService(start)
        } catch (_: Exception) {
            Toast.makeText(this, "TurboSave could not start audio playback.", Toast.LENGTH_LONG).show()
            finish()
        }
    }

    override fun onStart() {
        super.onStart()
        bound = bindService(Intent(this, AudioPlaybackService::class.java), connection, BIND_AUTO_CREATE)
        handler.post(refresh)
    }

    override fun onStop() {
        handler.removeCallbacks(refresh)
        if (bound) unbindService(connection)
        bound = false
        playback = null
        seeking = false
        super.onStop()
    }

    private fun render() {
        val service = playback
        title.text = service?.title?.ifBlank { null } ?: "Audio player"
        status.text = when {
            service == null -> "Opening player…"
            !service.hasTrack -> "No audio is playing."
            service.duration == 0 -> "Preparing audio…"
            else -> service.queuePosition
        }
        val playing = service?.playing == true
        playPause.setImageResource(if (playing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play)
        playPause.contentDescription = if (playing) "Pause" else "Play"
        playPause.isEnabled = (service?.duration ?: 0) > 0
        previous.isEnabled = service?.hasPrevious == true
        next.isEnabled = service?.hasNext == true
        stop.isEnabled = service?.hasTrack == true
        seek.isEnabled = playPause.isEnabled
        if (!seeking) {
            seek.max = (service?.duration ?: 0).coerceAtLeast(1)
            seek.progress = service?.position ?: 0
            updateTime(seek.progress, seek.max)
        }
    }

    private fun updateTime(position: Int, duration: Int) {
        fun label(ms: Int): String {
            val seconds = ms / 1000
            return "%d:%02d".format(seconds / 60, seconds % 60)
        }
        time.text = "${label(position)} / ${label(duration)}"
    }

    private fun control(icon: Int, label: String, action: () -> Unit) = ImageButton(this).apply {
        setImageResource(icon)
        contentDescription = label
        layoutParams = LinearLayout.LayoutParams(dp(56), dp(48))
        setOnClickListener { action() }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    companion object {
        internal fun intent(context: Context, tracks: ArrayList<Uri> = arrayListOf()) =
            Intent(context, AudioPlaybackActivity::class.java)
                .putParcelableArrayListExtra(AudioPlaybackService.TRACKS, tracks)
    }
}
