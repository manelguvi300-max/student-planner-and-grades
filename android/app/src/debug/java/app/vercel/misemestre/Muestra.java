package app.vercel.misemestre;

import android.app.Activity;
import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.ComponentName;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Bundle;
import android.os.Handler;
import android.util.Log;
import android.util.SizeF;
import android.widget.FrameLayout;

import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Pone los widgets de verdad (como los pondría la pantalla de inicio) en cada tamaño y guarda una imagen de cada uno.
 * adb shell appwidget grantbind --package app.vercel.misemestre --user 0
 * adb shell am start -n app.vercel.misemestre/.Muestra --es w "Ahora:150x70,Ahora:300x180"
 */
public class Muestra extends Activity {
    private AppWidgetHost host;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        host = new AppWidgetHost(this, 7);
        host.deleteHost();
        host = new AppWidgetHost(this, 7);
        host.startListening();
        AppWidgetManager m = AppWidgetManager.getInstance(this);
        FrameLayout f = new FrameLayout(this);
        setContentView(f);
        float d = getResources().getDisplayMetrics().density;
        List<AppWidgetHostView> vs = new ArrayList<>();
        List<String> ns = new ArrayList<>();
        String sufijo = getIntent().getStringExtra("s");
        for (String s : getIntent().getStringExtra("w").split(",")) {
            String[] p = s.split(":|(?<=\\d)x");
            int w = Integer.parseInt(p[1]), h = Integer.parseInt(p[2]), id = host.allocateAppWidgetId();
            ComponentName n = new ComponentName(this, getPackageName() + ".Widget$" + p[0]);
            Bundle o = new Bundle();
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w); o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w);
            o.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h); o.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h);
            ArrayList<SizeF> t = new ArrayList<>(); t.add(new SizeF(w, h));
            o.putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, t);
            if (!m.bindAppWidgetIdIfAllowed(id, n, o)) { Log.e("Muestra", "sin permiso"); finish(); return; }
            AppWidgetProviderInfo i = m.getAppWidgetInfo(id);
            AppWidgetHostView v = host.createView(getApplicationContext(), id, i);
            v.setPadding(0, 0, 0, 0);
            f.addView(v, new FrameLayout.LayoutParams(Math.round(w * d), Math.round(h * d)));
            vs.add(v); ns.add(p[0] + "_" + w + "x" + h + (sufijo == null ? "" : sufijo));
        }
        new Handler(getMainLooper()).postDelayed(() -> {
            File dir = getExternalFilesDir("w");
            for (int i = 0; i < vs.size(); i++) {
                AppWidgetHostView v = vs.get(i);
                Bitmap x = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
                v.draw(new Canvas(x));
                try (FileOutputStream s = new FileOutputStream(new File(dir, ns.get(i) + ".png"))) { x.compress(Bitmap.CompressFormat.PNG, 100, s); } catch (Exception e) { Log.e("Muestra", "x", e); }
            }
            host.deleteHost();
            Log.i("Muestra", "LISTO " + vs.size());
            finish();
        }, 5000);
    }
}
