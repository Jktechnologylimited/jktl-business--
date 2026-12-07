type Params = Pick<URLSearchParams, "get">;
/** Only a known product destination is carried through account creation; never an arbitrary redirect. */
export function selectedDomain(params: Params) {
  const value = (params.get("domain") || "").trim().toLowerCase();
  return value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(value) &&
    value !== "jktl.com.ng" &&
    !value.endsWith(".jktl.com.ng")
    ? value
    : "";
}
export function emailIntent(params: Params) {
  if (params.get("next") === "website-invite") {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token) ? "?next=website-invite&invite=" + token : "";
  }
  if (["invoices", "payments"].includes(params.get("next") || ""))
    return "?next=" + params.get("next");
  if (params.get("next") === "plans") return "?next=plans";
  if (params.get("next") === "domains") {
    const domain = selectedDomain(params);
    return (
      "?next=domains" + (domain ? "&domain=" + encodeURIComponent(domain) : "")
    );
  }

  if (params.get("next") === "team-invite") {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token)
      ? "?next=team-invite&invite=" + token
      : "";
  }
  if (
    ["affiliate-invite", "partner-invite"].includes(params.get("next") || "")
  ) {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token)
      ? "?next=" + params.get("next") + "&invite=" + token
      : "";
  }
  if (params.get("next") === "programs") {
    const program = params.get("program");
    return (
      "?next=programs" +
      (program === "partner" || program === "affiliate"
        ? "&program=" + program
        : "")
    );
  }
  if (params.get("next") === "distribution") {
    const invite = params.get("invite") || "";
    return (
      "?next=distribution" +
      (/^[a-f0-9]{64}$/.test(invite) ? "&invite=" + invite : "")
    );
  }
  if (params.get("next") === "support") return "?next=support";
  if (params.get("next") !== "email") return "";
  const plan = params.get("emailPlan") || params.get("plan") || "";
  return (
    "?next=email" +
    (/^[a-z0-9-]{1,60}$/.test(plan)
      ? "&emailPlan=" + encodeURIComponent(plan)
      : "")
  );
}
export function emailDestination(params: Params) {
  if (params.get("next") === "website-invite") {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token) ? "/website-invitation?token=" + token : null;
  }
  if (params.get("next") === "invoices") return "/business/invoices";
  if (params.get("next") === "payments") return "/business/settings#payments";
  if (params.get("next") === "plans") return "/business/plans";
  if (params.get("next") === "domains") {
    const domain = selectedDomain(params);
    return (
      "/business/domains" +
      (domain ? "?domain=" + encodeURIComponent(domain) : "")
    );
  }

  if (params.get("next") === "team-invite") {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token)
      ? "/admin/invitation?token=" + token
      : null;
  }
  if (
    ["affiliate-invite", "partner-invite"].includes(params.get("next") || "")
  ) {
    const token = params.get("invite") || "";
    return /^[a-f0-9]{64}$/.test(token)
      ? (params.get("next") === "partner-invite"
          ? "/partners/invitation?token="
          : "/affiliates/invitation?token=") + token
      : null;
  }
  if (params.get("next") === "programs") {
    const program = params.get("program");
    return (
      "/business/programs/apply" +
      (program === "partner" || program === "affiliate"
        ? "?program=" + program
        : "")
    );
  }
  if (params.get("next") === "distribution") {
    const invite = params.get("invite") || "";
    return (
      "/business/distribution" +
      (/^[a-f0-9]{64}$/.test(invite) ? "?invite=" + invite : "")
    );
  }
  if (params.get("next") === "support") return "/business/help";
  const intent = emailIntent(params);
  if (!intent) return null;
  const plan = new URLSearchParams(intent).get("emailPlan");
  return "/business/email" + (plan ? "?plan=" + encodeURIComponent(plan) : "");
}
