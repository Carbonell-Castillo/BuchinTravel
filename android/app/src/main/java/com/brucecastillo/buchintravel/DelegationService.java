package com.brucecastillo.buchintravel;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;

import com.google.androidbrowserhelper.locationdelegation.LocationDelegationExtraCommandHandler;

/**
 * Recibe las notificaciones del sitio (Web Push) y las publica como notificaciones de la app.
 *
 * Por defecto la librería las pone en un canal de importancia "predeterminada": llegan a la
 * barra de notificaciones pero NO aparecen como ventana emergente. Aquí se publican en el canal
 * "Avisos del viaje" con importancia ALTA (ventana emergente, sonido y vibración), que es lo
 * que se espera de un aviso de vuelo, tren o "hora de salir".
 */
public class DelegationService extends
        com.google.androidbrowserhelper.trusted.DelegationService {

    /** Canal nuevo: la importancia de un canal ya creado no se puede subir desde la app */
    private static final String CHANNEL_ID = "avisos_viaje";

    @Override
    public void onCreate() {
        super.onCreate();
        registerExtraCommandHandler(new LocationDelegationExtraCommandHandler());
    }

    @Override
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId,
            Notification notification, String channelName) {
        if (!NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            return false;
        }
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) {
            return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
        }

        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL_ID);
            if (channel == null) {
                channel = new NotificationChannel(CHANNEL_ID, "Avisos del viaje", NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("Vuelos, trenes, hora de salir a tus planes, hospedaje y cambios del viaje");
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[] {0, 120, 80, 120});
                channel.enableLights(true);
                channel.setLightColor(0xFFF95D35);
                channel.setShowBadge(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
                manager.createNotificationChannel(channel);
            } else if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE) {
                return false; // el usuario apagó este canal
            }
            builder = Notification.Builder.recoverBuilder(this, notification).setChannelId(CHANNEL_ID);
        } else {
            // Android 7 o anterior: prioridad alta + sonido/vibración = ventana emergente
            builder = Notification.Builder.recoverBuilder(this, notification)
                    .setPriority(Notification.PRIORITY_HIGH)
                    .setDefaults(Notification.DEFAULT_ALL);
        }
        builder.setCategory(Notification.CATEGORY_REMINDER)
                .setColor(0xFFF95D35)
                .setVisibility(Notification.VISIBILITY_PRIVATE);

        manager.notify(platformTag, platformId, builder.build());
        return true;
    }
}
