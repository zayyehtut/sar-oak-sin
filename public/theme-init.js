(function () {
  try {
    var root = document.documentElement;
    var savedTheme = window.localStorage.getItem("saroak-theme");
    if (savedTheme === "paper" || savedTheme === "sepia" || savedTheme === "night") {
      root.setAttribute("data-theme", savedTheme);
    } else if (!root.getAttribute("data-theme")) {
      root.setAttribute("data-theme", "paper");
    }

    var savedLang = window.localStorage.getItem("saroak-lang");
    if (savedLang === "my" || savedLang === "en") {
      root.setAttribute("lang", savedLang);
    } else {
      root.setAttribute("lang", "my");
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
})();
