package expo.modules.appgate

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build

/**
 * Leaves the companion's line in the system shade, the same place as a chat
 * message. The accessibility service posts it because the JS app may be asleep.
 */
object CompanionNotifier {
  private const val CHANNEL_ID = "wifeapp_companion"
  private const val NOTIFICATION_ID = 4101

  fun show(context: Context, title: String, body: String) {
    if (!canPost(context)) return
    val appContext = context.applicationContext
    val manager = appContext.getSystemService(NotificationManager::class.java) ?: return
    ensureChannel(manager)
    val launch = appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or pendingImmutable()
    val tap = launch?.let { PendingIntent.getActivity(appContext, 0, it, flags) }
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(appContext, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(appContext)
    }
    builder
      .setSmallIcon(android.R.drawable.stat_notify_chat)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_MESSAGE)
    if (tap != null) builder.setContentIntent(tap)
    manager.notify(NOTIFICATION_ID, builder.build())
  }

  fun cancel(context: Context) {
    val manager = context.applicationContext.getSystemService(NotificationManager::class.java) ?: return
    manager.cancel(NOTIFICATION_ID)
  }

  /** Keeps one message for the oldest unanswered visit, or clears the shade. */
  fun sync(context: Context) {
    val item = GateStore.oldestOpenPending(context)
    if (item == null) {
      cancel(context)
      return
    }
    val config = GateStore.getOverlayConfig(context)
    val label = config.labelFor(item.optString("packageName"))
    val title = if (config.role == "esposo") "Tu esposo" else "Tu esposa"
    show(context, title, "Cuando puedas, cuéntame lo de $label.")
  }

  private fun canPost(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < 33) return true
    return context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED
  }

  private fun ensureChannel(manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Mensajes",
      NotificationManager.IMPORTANCE_DEFAULT
    ).apply {
      description = "Lo que te escribe tu pareja"
    }
    manager.createNotificationChannel(channel)
  }

  private fun pendingImmutable(): Int {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
  }
}
