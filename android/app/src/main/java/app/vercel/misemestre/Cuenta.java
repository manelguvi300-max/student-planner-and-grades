package app.vercel.misemestre;

import android.accounts.AbstractAccountAuthenticator;
import android.accounts.Account;
import android.accounts.AccountAuthenticatorResponse;
import android.accounts.AccountManager;
import android.app.Service;
import android.content.AbstractThreadedSyncAdapter;
import android.content.ContentProviderClient;
import android.content.Intent;
import android.content.SyncResult;
import android.os.Bundle;
import android.os.IBinder;

/**
 * La cuenta «Mi semestre» del celular, dueña del calendario. Google Calendar no muestra los calendarios locales que crea
 * otra app (en el emulador sí, en un celular con cuenta de Google no), pero sí los de una cuenta registrada, como hacen
 * las apps de suscripción a calendarios. No guarda clave ni sincroniza nada propio: «Actualizar» en el calendario trae
 * los datos otra vez. Quitarla desde los ajustes del celular es lo mismo que «Quitar».
 */
public class Cuenta extends Service {
    @Override
    public IBinder onBind(Intent i) {
        if (AccountManager.ACTION_AUTHENTICATOR_INTENT.equals(i.getAction())) return new Autentica().getIBinder();
        return new Actualiza().getSyncAdapterBinder();
    }

    private class Autentica extends AbstractAccountAuthenticator {
        Autentica() { super(Cuenta.this); }

        /** Desde «Agregar cuenta» de los ajustes: se agrega desde la app. */
        @Override public Bundle addAccount(AccountAuthenticatorResponse r, String tipo, String token, String[] f, Bundle o) {
            Bundle b = new Bundle();
            b.putParcelable(AccountManager.KEY_INTENT, new Intent(Cuenta.this, Inicio.class));
            return b;
        }

        @Override public Bundle getAccountRemovalAllowed(AccountAuthenticatorResponse r, Account a) {
            Calendario.olvidar(Cuenta.this); // la quitaron desde los ajustes: que no vuelva sola
            Bundle b = new Bundle();
            b.putBoolean(AccountManager.KEY_BOOLEAN_RESULT, true);
            return b;
        }

        @Override public Bundle editProperties(AccountAuthenticatorResponse r, String t) { return null; }
        @Override public Bundle confirmCredentials(AccountAuthenticatorResponse r, Account a, Bundle o) { return null; }
        @Override public Bundle getAuthToken(AccountAuthenticatorResponse r, Account a, String t, Bundle o) { return null; }
        @Override public String getAuthTokenLabel(String t) { return null; }
        @Override public Bundle updateCredentials(AccountAuthenticatorResponse r, Account a, String t, Bundle o) { return null; }
        @Override public Bundle hasFeatures(AccountAuthenticatorResponse r, Account a, String[] f) { return null; }
    }

    private class Actualiza extends AbstractThreadedSyncAdapter {
        Actualiza() { super(Cuenta.this, true); }

        @Override public void onPerformSync(Account a, Bundle e, String autoridad, ContentProviderClient p, SyncResult r) {
            Datos.bajar(getContext()); // al terminar rehace el calendario
        }
    }
}
