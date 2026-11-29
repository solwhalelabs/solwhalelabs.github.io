/* SolWhale Labs /learn/ quizzes.
 * Vanilla JS, no storage, no network, no tracking. Loaded only on topic pages. */
(function () {
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function markChoice(btn, ok) {
    btn.classList.add(ok ? "is-right" : "is-wrong");
    btn.setAttribute("aria-pressed", "true");
  }

  function tallyQuiz(root) {
    var items = root.querySelectorAll(".learn-quiz-item");
    var right = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].classList.contains("is-correct")) right += 1;
    }
    var result = root.querySelector(".learn-quiz-result");
    var retry = root.querySelector(".learn-quiz-retry");
    if (result) {
      result.hidden = false;
      result.textContent = "You got " + right + " of " + items.length + " right.";
    }
    if (retry) retry.hidden = false;
  }

  function resetQuiz(root) {
    var items = root.querySelectorAll(".learn-quiz-item");
    for (var i = 0; i < items.length; i++) {
      items[i].classList.remove("is-answered", "is-correct", "is-incorrect");
      var verdict = items[i].querySelector(".learn-quiz-verdict");
      if (verdict) verdict.textContent = "";
      var buttons = items[i].querySelectorAll(".learn-quiz-choice");
      for (var j = 0; j < buttons.length; j++) {
        buttons[j].disabled = false;
        buttons[j].classList.remove("is-right", "is-wrong", "is-missed");
        buttons[j].removeAttribute("aria-pressed");
      }
    }
    var result = root.querySelector(".learn-quiz-result");
    var retry = root.querySelector(".learn-quiz-retry");
    if (result) { result.hidden = true; result.textContent = ""; }
    if (retry) retry.hidden = true;
  }

  function bindItem(item, root) {
    var answer = parseInt(item.getAttribute("data-answer"), 10);
    var buttons = item.querySelectorAll(".learn-quiz-choice");
    for (var i = 0; i < buttons.length; i++) {
      (function (index, btn) {
        btn.addEventListener("click", function () {
          if (item.classList.contains("is-answered")) return;
          var ok = index === answer;
          item.classList.add("is-answered", ok ? "is-correct" : "is-incorrect");
          markChoice(btn, ok);
          var verdict = item.querySelector(".learn-quiz-verdict");
          if (verdict) verdict.textContent = ok ? "That's right. " : "Not this one. ";
          if (!ok && buttons[answer]) buttons[answer].classList.add("is-missed");
          for (var k = 0; k < buttons.length; k++) buttons[k].disabled = true;
          var total = root.querySelectorAll(".learn-quiz-item").length;
          var done = root.querySelectorAll(".learn-quiz-item.is-answered").length;
          if (done === total) tallyQuiz(root);
        });
      })(i, buttons[i]);
    }
  }

  ready(function () {
    var root = document.querySelector(".learn-quiz");
    if (!root) return;
    var items = root.querySelectorAll(".learn-quiz-item");
    for (var i = 0; i < items.length; i++) bindItem(items[i], root);
    var retry = root.querySelector(".learn-quiz-retry");
    if (retry) retry.addEventListener("click", function () { resetQuiz(root); });
  });
})();
