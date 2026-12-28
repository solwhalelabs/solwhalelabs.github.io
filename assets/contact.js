(function () {
  "use strict";
  var form = document.getElementById("contact-ticket-form");
  if (!form) return;
  var department = document.getElementById("ticket-department");
  var submit = document.getElementById("ticket-submit");
  var errorBox = document.getElementById("ticket-error");
  var success = document.getElementById("ticket-success");
  var another = document.getElementById("ticket-another");
  var cards = Array.prototype.slice.call(document.querySelectorAll(".contact-card"));
  var busy = false;
  var initialButton = submit.innerHTML;

  function markDepartment() {
    cards.forEach(function (card) {
      card.classList.toggle("is-selected", card.getAttribute("data-department") === department.value);
    });
  }
  function resetSuccess() {
    success.hidden = true;
    form.hidden = false;
    errorBox.hidden = true;
  }
  function selectDepartment(value) {
    if (busy) return;
    department.value = value;
    markDepartment();
    resetSuccess();
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("open-ticket").scrollIntoView({behavior:reduced ? "auto" : "smooth",block:"start"});
    department.focus({preventScroll:true});
  }
  document.querySelectorAll("[data-select-department]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      selectDepartment(link.getAttribute("data-select-department"));
    });
  });
  cards.forEach(function (card) {
    card.addEventListener("click", function (event) {
      if (event.target.closest("a,button,input,select,textarea")) return;
      if (window.getSelection && String(window.getSelection()).length) return;
      selectDepartment(card.getAttribute("data-department"));
    });
  });
  department.addEventListener("change", markDepartment);

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    errorBox.scrollIntoView({block:"nearest"});
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    errorBox.hidden = true;
    var data = new FormData(form);
    var payload = {};
    ["department","name","email","subject","message","website"].forEach(function (key) {
      payload[key] = String(data.get(key) || "").trim();
    });
    for (var i = 0; i < 5; i++) {
      var key = ["department","name","email","subject","message"][i];
      if (!payload[key]) {
        showError("Please complete all required fields.");
        form.elements[key].focus();
        return;
      }
    }
    busy = true;
    submit.disabled = true;
    submit.textContent = "Sending ticket…";
    form.setAttribute("aria-busy","true");
    var controller = new AbortController();
    var timer = window.setTimeout(function () { controller.abort(); }, 30000);
    try {
      var response = await fetch("https://api.solwhalelabs.com/contact/ticket", {
        method:"POST",
        mode:"cors",
        credentials:"omit",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
        signal:controller.signal
      });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok || !/^SW-[A-Z2-9]{6}$/.test(result.ticketId || "")) {
        throw new Error(result.error || "We could not send your ticket. Please try again or email the department directly.");
      }
      document.getElementById("ticket-success-id").textContent = result.ticketId;
      document.getElementById("ticket-success-department").textContent = department.options[department.selectedIndex].text;
      document.getElementById("ticket-success-detail").textContent = result.confirmationSent
        ? "A confirmation email has been sent to " + payload.email + ". We aim to reply within 1 business day."
        : "Your ticket is open. Please keep this reference for follow-up. We aim to reply within 1 business day.";
      form.reset();
      form.hidden = true;
      success.hidden = false;
      cards.forEach(function (card) { card.classList.remove("is-selected"); });
      success.focus({preventScroll:true});
      success.scrollIntoView({block:"nearest",behavior:"auto"});
    } catch (error) {
      var message = error && error.name === "AbortError"
        ? "The request timed out. Please wait a moment before trying again, or email the department directly."
        : error instanceof TypeError
          ? "We could not connect. Please try again or email the department directly."
          : (error && error.message) || "We could not send your ticket. Please try again.";
      showError(message);
    } finally {
      window.clearTimeout(timer);
      busy = false;
      submit.disabled = false;
      submit.innerHTML = initialButton;
      form.removeAttribute("aria-busy");
    }
  });
  another.addEventListener("click", function () {
    resetSuccess();
    department.focus();
  });
})();
