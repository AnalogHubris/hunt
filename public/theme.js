(function () {
  var theme = "light";
  try {
    var stored = localStorage.getItem("hunt-theme");
    if (stored === "dark" || stored === "light") theme = stored;
    else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) theme = "dark";
  } catch { /* private browsing can block storage */ }
  var root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#101412" : "#F7F6F2");
})();
