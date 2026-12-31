(function () {
  const GA_ID = "G-3B091E5CBH";

  function normalizePath(path) {
    if (!path) return "/";
    return path.endsWith("/") ? path : path + "/";
  }

  if (window.__kurashiAnalyticsLoaded) return;
  window.__kurashiAnalyticsLoaded = true;

  window.dataLayer = window.dataLayer || [];

  function gtag() {
    window.dataLayer.push(arguments);
  }

  window.gtag = gtag;

  const script = document.createElement("script");
  script.async = true;
  script.src =
    "https://www.googletagmanager.com/gtag/js?id=" +
    encodeURIComponent(GA_ID);

  document.head.appendChild(script);

  gtag("js", new Date());

  gtag("config", GA_ID, {
    send_page_view: true,
  });

  function sendEvent(name, params) {
    if (typeof window.gtag !== "function") return;

    window.gtag("event", name, {
      ...params,
      page_path: window.location.pathname,
      page_title: document.title,
    });
  }

  // Track the first interaction with older (non-React) calculators without
  // collecting a user's entered monetary values or other form content.
  let legacyInputStarted = false;
  document.addEventListener("input", function(event) {
    if (legacyInputStarted || !event.target?.closest) return;
    const field = event.target;
    if (!field.matches("input, select")) return;
    if (!document.body?.dataset.calculator && !field.closest("#calculator")) return;
    legacyInputStarted = true;
    sendEvent("legacy_calculator_input_start", {
      calculator_type: document.body?.dataset.calculator || "guide"
    });
  });

  document.addEventListener("click", function (event) {
    const target = event.target.closest("a, button");

    if (!target) return;

    const text =
      target.textContent
        ?.replace(/\s+/g, " ")
        .trim()
        .slice(0, 100) || "";

    if (
      target.matches(".forecast-result-button") ||
      target.matches(".forecast-sticky-link") ||
      target.matches(".primary-cta") ||
      target.matches(".header-cta")
    ) {
      sendEvent("seo_cta_click", {
        cta_text: text,
        cta_location:
          target.className || "seo_cta",
        destination:
          target.getAttribute("href") || "",
      });
    }

    if (
      target.matches('[data-testid="button-start"]')
    ) {
      sendEvent("forecast_start", {
        button_text: text,
      });
    }

    if (target.matches("[data-home-featured]")) {
      sendEvent("home_feature_click", {
        feature_category:
          target.getAttribute("data-featured-category") || "",
        link_text: text,
        destination:
          target.getAttribute("href") || "",
      });
    }

    // Search visitors should be able to reach the comparison tools directly.
    // Event parameters contain only fixed route labels, never user input.
    const plannerEntry = target.closest('a[data-planner-entry]');
    if (plannerEntry) {
      sendEvent('planner_article_click', {
        planner_category: plannerEntry.getAttribute('data-planner-entry') || '',
        destination: '/'
      });
    }
    const comparisonAnchor = target.closest('a[href^="/moving-value-calculator/"], a[href^="/repair-or-replace-calculator/"], a[href^="/car-or-no-car-calculator/"]');
    const currentPath = normalizePath(window.location.pathname);
    const isGuidePage = currentPath !== "/" &&
      !["/moving-value-calculator/", "/repair-or-replace-calculator/", "/car-or-no-car-calculator/"].includes(currentPath);
    if (comparisonAnchor && isGuidePage) {
      const destination = comparisonAnchor.getAttribute("href") || "";
      const comparisonTool = destination.startsWith("/moving") ? "move" :
        destination.startsWith("/repair") ? "appliance" : "car";
      sendEvent("comparison_article_click", {
        comparison_tool: comparisonTool,
        destination
      });
    }

    if (currentPath === "/" && target.matches("[data-home-tool]")) {
      sendEvent("home_tool_click", {
        link_text: text,
        destination:
          target.getAttribute("href") || "",
      });
    }

    if (currentPath === "/" && target.matches("[data-home-guide]")) {
      sendEvent("home_guide_click", {
        link_text: text,
        destination:
          target.getAttribute("href") || "",
      });
    }

    if (
      normalizePath(window.location.pathname) === "/life-cost-tools/" &&
      target.matches(".tool-card")
    ) {
      sendEvent("tools_hub_click", {
        link_text: text,
        destination:
          target.getAttribute("href") || "",
      });
    }
  });
})();
