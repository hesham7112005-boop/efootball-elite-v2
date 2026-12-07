/* Adds an "install app" button. Chrome/Android shows the real install prompt;
   iOS Safari has no prompt API, so the button explains Share > Add to Home Screen. */
(function () {
  var btn = null, deferred = null;
  var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  function standalone() {
    try { return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; }
    catch (e) { return false; }
  }
  function sheet(txt) {
    var d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;padding:20px";
    var c = document.createElement("div");
    c.style.cssText = "max-width:340px;background:#171008;border:1px solid rgba(255,213,74,.35);border-radius:18px;padding:18px;color:#f3e9d6;font:600 15px/1.7 inherit;text-align:right;direction:rtl";
    c.innerHTML = txt;
    var b = document.createElement("button");
    b.textContent = "تمام";
    b.style.cssText = "margin-top:14px;width:100%;height:44px;border-radius:12px;border:0;background:#ffd54a;color:#1a1206;font:800 15px inherit";
    b.onclick = function () { d.remove(); };
    c.appendChild(b);
    d.appendChild(c);
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    document.body.appendChild(d);
  }
  function place() {
    if (btn || standalone() || !document.body) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "تثبيت التطبيق";
    btn.style.cssText = "position:fixed;left:12px;bottom:78px;z-index:9998;padding:10px 14px;border-radius:999px;border:1px solid rgba(255,213,74,.5);background:#1a1206;color:#ffd54a;font:800 13px inherit;box-shadow:0 8px 20px rgba(0,0,0,.5)";
    btn.onclick = function () {
      if (deferred) {
        deferred.prompt();
        if (deferred.userChoice) deferred.userChoice.then(function () { deferred = null; if (btn) { btn.remove(); btn = null; } });
        return;
      }
      sheet(ios
        ? "لتثبيت التطبيق على الآيفون:<br>1) اضغط زر المشاركة<br>2) اختار «إضافة إلى الشاشة الرئيسية»<br>3) اضغط «إضافة»"
        : "افتح قائمة المتصفح (⋮) واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».");
    };
    document.body.appendChild(btn);
  }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; place(); });
  window.addEventListener("appinstalled", function () { if (btn) { btn.remove(); btn = null; } });
  if (ios && !standalone()) setTimeout(place, 2500);
})();
