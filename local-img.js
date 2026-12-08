/* Serves mirrored images from the repo and falls back to Supabase Storage when a file
   is not mirrored yet (e.g. a photo uploaded from the admin panel after the last sync). */
(function () {
  var SB = "https://sfqwvdmorvgjelnjnmvp.supabase.co/storage/v1/object";
  var B = new URL("img/", document.baseURI).href;

  function fy(u) {
    var k = "/object/sign/fy_photos/", i = u.indexOf(k);
    if (i < 0) return null;
    var p = u.slice(i + k.length).split("?")[0];
    return p ? B + "fy_photos/" + p : null;
  }
  function pub(u) {
    var k = "/object/public/", i = u.indexOf(k);
    if (i < 0) return null;
    var r = u.slice(i + k.length).split("?")[0];
    return /^(photos|lg-shots)\//.test(r) ? B + r : null;
  }
  function localSb(s) {
    if (s.indexOf(B) !== 0) return null;
    var r = s.slice(B.length);
    return /^(photos|lg-shots)\//.test(r) ? SB + "/public/" + r : null;
  }


  /* The app sometimes assigns the signed Supabase URL straight to <img>.src, and the
     request leaves before the observer below can swap it. Rewrite at assignment time. */
  try {
    var d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    if (d && d.set && d.get) {
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        configurable: true,
        enumerable: d.enumerable,
        get: function () { return d.get.call(this); },
        set: function (v) {
          var s = v == null ? "" : String(v);
          var l = fy(s) || pub(s);
          if (!l) return d.set.call(this, s);
          try {
            if (!this.dataset.sb) this.dataset.sb = s;
            if (!this.dataset.lfs) {
              this.dataset.lfs = "1";
              var self = this;
              this.addEventListener("error", function () {
                var orig = self.dataset.sb;
                if (orig && self.dataset.lfs) { self.dataset.lfs = ""; d.set.call(self, orig); }
              });
            }
          } catch (e) {}
          return d.set.call(this, l);
        }
      });
    }
  } catch (e) {}

  var of = window.fetch;
  if (of) {
    window.fetch = function (a, b) {
      try {
        var u = typeof a === "string" ? a : (a && a.url) || "";
        var m = ((b && b.method) || "GET").toUpperCase();
        if (m === "POST" && u.indexOf("/object/sign/fy_photos/") >= 0) {
          var nm = u.split("/object/sign/fy_photos/")[1].split("?")[0];
          return of.call(this, B + "fy_photos/" + nm, { method: "HEAD", credentials: "omit" }).then(function (r) {
            if (r && r.ok) {
              return new Response(JSON.stringify({ signedURL: "/object/sign/fy_photos/" + nm }),
                { status: 200, headers: { "Content-Type": "application/json" } });
            }
            return of.call(window, a, b);
          }).catch(function () { return of.call(window, a, b); });
        }
        if (m === "GET") {
          var l = fy(u) || pub(u);
          if (l) {
            return of.call(this, l, { method: "GET", credentials: "omit" }).then(function (r) {
              if (r && r.ok) return r;
              return of.call(window, a, b);
            });
          }
        }
      } catch (e) {}
      return of.apply(this, arguments);
    };
  }

  function arm(im) {
    if (!im || im.tagName !== "IMG" || !im.getAttribute) return;
    var s = im.getAttribute("src");
    if (!s) return;
    var l = fy(s) || pub(s);
    if (l && !im.dataset.lf) {
      im.dataset.lf = "1";
      im.dataset.sb = s;
      im.src = l;
      return arm(im);
    }
    var t = localSb(s);
    if (t && !im.dataset.arm) {
      im.dataset.arm = "1";
      im.addEventListener("error", function () {
        if (im.dataset.arm) {
          im.dataset.arm = "";
          im.src = t;
        }
      });
    }
  }
  function sweep(r) {
    if (!r || r.nodeType !== 1) return;
    arm(r);
    if (r.querySelectorAll) {
      var a = r.querySelectorAll("img");
      for (var i = 0; i < a.length; i++) arm(a[i]);
    }
  }
  try {
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === "attributes") arm(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) sweep(m.addedNodes[j]);
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
  } catch (e) {}
  function all() { if (document.body) sweep(document.body); }
  if (document.readyState !== "loading") all();
  else document.addEventListener("DOMContentLoaded", all);
  setInterval(all, 3000);
})();
