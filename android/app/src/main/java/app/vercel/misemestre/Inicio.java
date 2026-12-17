package app.vercel.misemestre;

import android.net.Uri;
import android.os.Bundle;

import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** La app: abre la web a pantalla completa con el navegador del celular. Al salir, los widgets se ponen al día. */
public class Inicio extends LauncherActivity {
    /** La sección que pidió el widget o el atajo, solo si es de nuestra web. Con la versión, para que la web avise si hay una nueva. */
    @Override
    protected Uri getLaunchingUrl() {
        Uri u = getIntent().getData();
        return u != null && u.toString().startsWith(BuildConfig.WEB + "/") ? u.buildUpon().appendQueryParameter("app", "" + BuildConfig.VERSION_CODE).build() : super.getLaunchingUrl();
    }

    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        return new CustomTabsCallback() {
            @Override
            public void onNavigationEvent(int evento, Bundle extras) {
                if (evento == TAB_HIDDEN) Sincroniza.pronto(getApplicationContext());
            }
        };
    }

    @Override
    protected void onDestroy() {
        Sincroniza.pronto(getApplicationContext());
        super.onDestroy();
    }
}
