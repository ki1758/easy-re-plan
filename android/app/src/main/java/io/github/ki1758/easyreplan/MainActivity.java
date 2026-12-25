package io.github.ki1758.easyreplan;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static long lastGone = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (getBridge() == null || getBridge().getWebView() == null) return;
        // 폰의 글자 크기 설정을 따르되 115%까지만 키워서 칸 밖으로 넘치지 않게 함
        WebSettings ws = getBridge().getWebView().getSettings();
        if (ws.getTextZoom() > 115) ws.setTextZoom(115);

        // 뒤로 가기: 앱 안에서 앞 화면으로 돌아가고, 오늘 화면에서만 앱을 내린다(app.js의 appBack)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript("window.appBack ? window.appBack() : false", handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });

        // 메모리가 모자라 화면 프로그램(웹뷰)만 죽으면 앱이 통째로 꺼지지 않고 화면을 다시 띄운다. 기록은 이미 저장돼 있음.
        // 20초 안에 또 죽으면 끝없이 되풀이하지 않게 그대로 꺼지도록 둔다.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = SystemClock.elapsedRealtime();
                if (lastGone != 0 && now - lastGone < 20000) return false;
                lastGone = now;
                recreate();
                return true;
            }
        });
    }
}
