package app.vercel.misemestre;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;

import androidx.browser.trusted.Token;
import androidx.browser.trusted.TokenStore;
import androidx.browser.trusted.TrustedWebActivityCallbackRemote;

import com.google.androidbrowserhelper.trusted.DelegationService;
import com.google.androidbrowserhelper.trusted.NotificationUtils;
import com.google.androidbrowserhelper.trusted.TwaProviderPicker;

/**
 * Chrome le pregunta a este servicio si la web puede mostrar avisos, y muestra los que llegan como de esta app.
 * Chrome guarda la respuesta mientras siga vivo (cerrar la app no lo cierra) y con «bloqueado» no vuelve a preguntar. La librería
 * contesta «bloqueado» en cuanto se pidió una vez; aquí se contesta siempre «permitido» o «pregunta».
 */
public class Avisos extends DelegationService {
    static final String ESTADO = "permissionStatus", CANAL = "notificationChannelName";

    static boolean puede(Context c, String canal) {
        return canal == null ? c.getSystemService(NotificationManager.class).areNotificationsEnabled() : NotificationUtils.areNotificationsEnabled(c, canal);
    }
    static int estado(Context c, String canal) { return puede(c, canal) ? 0 : 2; } // 0 permitido, 1 bloqueado, 2 pregunta

    /**
     * La app solo le contesta al navegador que la abrió, y lo tiene anotado. Al borrar sus datos esa nota se pierde, Chrome pregunta
     * en ese mismo instante, y con un rechazo deja de tratar la web como parte de la app: después, el permiso fallaba sin preguntar.
     * Sin nota, vale el navegador con el que la app se abriría.
     */
    @Override
    public TokenStore getTokenStore() {
        TokenStore t = super.getTokenStore();
        String navegador = t.load() == null ? TwaProviderPicker.pickProvider(getPackageManager()).provider : null;
        if (navegador != null) t.store(Token.create(navegador, getPackageManager()));
        return t;
    }

    @Override
    public Bundle onExtraCommand(String orden, Bundle datos, TrustedWebActivityCallbackRemote r) {
        String canal = datos.getString(CANAL);
        Bundle b = new Bundle();
        if (canal != null && orden.equals("checkNotificationPermission")) b.putInt(ESTADO, estado(this, canal));
        else if (canal != null && orden.equals("getNotificationPermissionRequestPendingIntent"))
            // MUTABLE: Chrome le agrega a quién contestarle. Es explícito: solo puede abrir Permiso
            b.putParcelable("notificationPermissionRequestPendingIntent", PendingIntent.getActivity(this, 0, new Intent(this, Permiso.class).putExtra(CANAL, canal),
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)));
        else return super.onExtraCommand(orden, datos, r);
        b.putBoolean("success", true);
        return b;
    }

    /** Con «no», Chrome también guardaría «bloqueado». El aviso se descarta abajo. */
    @Override
    public boolean onAreNotificationsEnabled(String canal) { return true; }

    @Override
    public boolean onNotifyNotificationWithChannel(String etiqueta, int id, Notification n, String canal) {
        return puede(this, canal) && super.onNotifyNotificationWithChannel(etiqueta, id, n, canal);
    }
}
