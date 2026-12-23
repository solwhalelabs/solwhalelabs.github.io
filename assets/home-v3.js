(function(){var m=document.getElementById("main");if(!m)return;var tabs=[].slice.call(document.querySelectorAll('.v3-toggle [role="tab"]'));
var dflt=m.getAttribute("data-default-mode")==="business"?"business":"personal";
function set(mode,focus){m.setAttribute("data-mode",mode);document.body.setAttribute("data-mode",mode);tabs.forEach(function(t){var on=t.getAttribute("data-mode")===mode;t.setAttribute("aria-selected",on?"true":"false");t.tabIndex=on?0:-1;if(on&&focus)t.focus();var p=document.getElementById(t.getAttribute("aria-controls"));if(p)p.hidden=!on;});}
function fromHash(){var h=(location.hash||"").slice(1);if(h==="personal"||h==="business")return h;var el=h&&document.getElementById(h);if(el&&el.closest){var pn=el.closest(".v3-panel");if(pn&&(pn.id==="personal"||pn.id==="business"))return pn.id;}return dflt;}
function go(md,focus){set(md,focus);if(history.replaceState)history.replaceState(null,"",md===dflt&&dflt==="personal"?location.pathname:"#"+md);}
tabs.forEach(function(t,i){t.addEventListener("click",function(){go(t.getAttribute("data-mode"));});
t.addEventListener("keydown",function(e){if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();var n=tabs[(i+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length];set(n.getAttribute("data-mode"),true);}});});
window.addEventListener("hashchange",function(){var h=(location.hash||"").slice(1);if(h==="personal"||h==="business")set(h);});
set(fromHash());
if(window.SWLPay&&window.SWLPay.wirePayButtons)window.SWLPay.wirePayButtons(document);})();
