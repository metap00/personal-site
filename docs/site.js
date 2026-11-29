// Assembles the email address at runtime so it is not in the page source as plain text.
(function () {
  var links = document.querySelectorAll("a[data-mail-user]");
  for (var i = 0; i < links.length; i++) {
    var a = links[i];
    var addr = a.getAttribute("data-mail-user") + "@" + a.getAttribute("data-mail-domain");
    a.setAttribute("href", "mailto:" + addr);
    if (a.hasAttribute("data-mail-text")) {
      a.textContent = addr;
    }
  }
})();
