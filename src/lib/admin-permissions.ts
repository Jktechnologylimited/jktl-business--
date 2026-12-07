/**
 * What an admin account may do.
 *
 * Pure and dependency-free, so the rules that decide who can move money and who
 * cannot are unit tested rather than scattered across `if` statements in twenty
 * files. Every route and every server action asks this module, so there is one
 * answer to "may this person do that" instead of one per screen.
 *
 * Roles separate customer assistance, content, partner operations and ownership:
 *
 *   owner              — everything, including creating admins and running the
 *                        money job.
 *   affiliate_manager  — the partner side: approve, decline, payouts, and the
 *                        reports that let them do it without asking.
 *   analyst            — read-only insight. May generate aggregate report snapshots, but cannot change customer or financial records.
 *
 * Existing operational roles retain their capabilities. Growth staff may have
 * supported workspace permissions individually enabled or revoked by an Owner.
 */

export type AdminRole =
  | "owner"
  | "executive_associate"
  | "affiliate_manager"
  | "analyst"
  | "writer"
  | "editor"
  | "support"
  | "growth_gaming_lead";

export const EDITORIAL_PERMISSIONS = [
  "publish_releases",
  "publish_sensitive_updates",
] as const;

export const GROWTH_PERMISSIONS = [
  "growth_marketing",
  "growth_publish_approved",
  "growth_leads",
  "growth_applications",
  "growth_resources",
  "growth_games",
  "growth_community",
  "growth_analytics",
] as const;
export type GrowthPermission = (typeof GROWTH_PERMISSIONS)[number];
/** A capability, not a page. Pages are composed from these. */
export type AdminCapability =
  | (typeof EDITORIAL_PERMISSIONS)[number]
  | "review_content"
  | GrowthPermission
  | "growth_workspace"
  | "compose_email"
  | "manage_communications"
  | "manage_support"
  | "publish_reviews"
  | "manage_email"
  | "manage_chatbots"
  | "manage_features"
  | "manage_custom"
  | "manage_client_websites"
  | "fulfill_domains"
  | "manage_domains"
  | "manage_content"
  | "view_businesses"
  | "send_broadcasts"
  | "manage_affiliates"
  | "record_payouts"
  | "run_lead_engine"
  | "prepare_sales_leads"
  | "review_sales_leads"
  | "view_sales_workspace"
  | "import_leads"
  | "manage_company_finance"
  | "view_company_finance"
  | "view_insights"
  | "view_knowledge"
  | "view_team_structure"
  | "export_insights"
  | "manage_team"
  | "manage_own_payment_details"
  | "manage_team_payments"
  | "run_daily_job";

const MATRIX: Record<AdminRole, AdminCapability[]> = {
  executive_associate: [
    "manage_support",
    "compose_email",
    "view_insights",
    "export_insights",
  ],
  growth_gaming_lead: ["growth_workspace", ...GROWTH_PERMISSIONS],
  support: ["manage_support", "fulfill_domains"],
  owner: [
    "manage_chatbots",
    "manage_support",
    "publish_reviews",
    "manage_email",
    "manage_features",
    "manage_custom",
    "manage_domains",
    "manage_content",
    "view_businesses",
    "send_broadcasts",
    "manage_affiliates",
    "record_payouts",
    "run_lead_engine",
    "import_leads",
    "view_insights",
    "manage_team",
    "run_daily_job",
  ],
  writer: ["manage_content"],
  editor: [
    "manage_content",
    "review_content",
    "manage_features",
    "publish_reviews",
  ],
  affiliate_manager: [
    "compose_email",
    // The point of the role: approve partners, pay them, and see the numbers
    // needed to do both without asking the owner.
    "manage_affiliates",
    "record_payouts",
    "view_insights",
  ],
  analyst: [
    "export_insights",
    // Read-only, deliberately. An "analyst" who can approve a payout is a
    // mislabelled owner.
    "view_insights",
  ],
};

export function can(
  role: AdminRole,
  capability: AdminCapability,
  overrides: Record<string, boolean> = {},
): boolean {
  if (role === "owner") return true;
  if (capability === "review_sales_leads") return role === "executive_associate";
  if (capability === "prepare_sales_leads") {
    if (role === "executive_associate") return true;
    if (role === "growth_gaming_lead") return can(role, "growth_leads", overrides);
    return ["support", "affiliate_manager", "writer", "editor"].includes(role) && overrides.prepare_sales_leads === true;
  }
  if (capability === "view_sales_workspace") return can(role, "prepare_sales_leads", overrides) || can(role, "review_sales_leads", overrides);
  if (capability === "view_company_finance")
    return role === "analyst" && overrides.view_company_finance === true;
  if (capability === "manage_company_finance") return false;
  if (capability === "manage_own_payment_details")
    return Object.hasOwn(MATRIX, role);
  if (capability === "manage_team_payments") return false;
  if (capability === "view_knowledge" || capability === "view_team_structure")
    return role in MATRIX;
  if (
    role === "editor" &&
    (EDITORIAL_PERMISSIONS as readonly string[]).includes(capability)
  )
    return overrides[capability] === true;
  if (
    role === "growth_gaming_lead" &&
    (GROWTH_PERMISSIONS as readonly string[]).includes(capability)
  ) {
    const override = overrides[capability];
    return override === undefined
      ? MATRIX[role].includes(capability)
      : override === true;
  }
  return MATRIX[role]?.includes(capability) ?? false;
}

/** Unknown roles get nothing. A role typo in the database must fail closed. */
export function normaliseRole(role: string | null | undefined): AdminRole {
  return role === "executive_associate" ||
    role === "growth_gaming_lead" ||
    role === "owner" ||
    role === "affiliate_manager" ||
    role === "analyst" ||
    role === "writer" ||
    role === "editor" ||
    role === "support"
    ? role
    : "analyst";
}

export const ROLE_LABEL: Record<AdminRole, string> = {
  executive_associate: "Executive Associate",
  growth_gaming_lead: "Growth & Gaming Lead",
  support: "Support",
  owner: "Owner",
  writer: "Writer",
  editor: "Editor",
  affiliate_manager: "Affiliate manager",
  analyst: "Analyst (read-only)",
};

export const ROLE_DESCRIPTION: Record<AdminRole, string> = {
  executive_associate:
    "Coordinate operations, support, communications and reports. Review prepared sales leads and assign outreach to the Founder. No external sales outreach, payouts, financial changes, credentials or team management.",
  growth_gaming_lead:
    "Marketing execution, customer acquisition, affiliate and partner growth, community engagement, and approved JKTL Games content. No financial, infrastructure or team management authority.",
  support:
    "Help customers through the support queue. Limited, customer-authorized website assistance; sensitive requests go to an owner. No payments, private customer records, passwords or team access.",
  writer:
    "Create and submit your own Columns, Blog, Releases and Updates. Manage your author profile. No publishing or unrelated team access.",
  editor:
    "Review assigned content and publish approved Blog and Columns. Official releases and sensitive updates require extra permission and Owner authorization.",
  owner:
    "Everything: businesses, broadcasts, the lead engine, money and team accounts.",
  affiliate_manager:
    "The partner programme: approve or decline applications, record payouts, and see the reports.",
  analyst:
    "Read-only. An Owner must explicitly grant access to sensitive company financial reports. Cannot change financial or customer records.",
};

/** Choose a permitted landing page; company reports require explicit access. */
export function adminLandingPath(
  role: AdminRole,
  permissions: Record<string, boolean> = {},
) {
  if (can(role, "view_company_finance", permissions)) return "/admin/insights";
  if (role === "executive_associate") return "/admin/team/structure";
  if (can(role, "growth_workspace", permissions)) return "/admin/growth";
  if (can(role, "manage_support", permissions)) return "/admin/support";
  if (can(role, "manage_content", permissions)) return "/admin/content";
  if (can(role, "manage_affiliates", permissions)) return "/admin/affiliates";
  return can(role, "view_knowledge", permissions)
    ? "/admin/knowledge"
    : "/admin/login";
}
/** Owner's default; use adminLandingPath for authenticated role routing. */
export const LANDING_PATH = "/admin/insights";

export interface AdminNavItem {
  href: string;
  label: string;
  /** The capability required to see it. */
  capability: AdminCapability;
}

/**
 * The navigation, filtered by capability.
 *
 * Order is by how often an operator needs it, which is not the same as the order
 * the pages were built in: insights first because it is where you find out what
 * needs attention, then the queues.
 */
export const ADMIN_NAV: AdminNavItem[] = [
  {
    href: "/admin/team/payment-details",
    label: "My payment details",
    capability: "manage_own_payment_details",
  },
  {
    href: "/admin/team/payments",
    label: "Team payment details",
    capability: "manage_team_payments",
  },
  {
    href: "/admin/team/structure",
    label: "Team structure",
    capability: "view_team_structure",
  },
  {
    href: "/admin/knowledge",
    label: "Knowledge base",
    capability: "view_knowledge",
  },
  {
    href: "/admin/chatbot",
    label: "AI Chatbot",
    capability: "manage_chatbots",
  },
  {
    href: "/admin/emails",
    label: "Emails",
    capability: "compose_email",
  },
  {
    href: "/admin/emails/renewals",
    label: "Renewals & reminders",
    capability: "manage_communications",
  },
  {
    href: "/admin/partner-support",
    label: "Partner support",
    capability: "manage_support",
  },
  {
    href: "/admin/distribution",
    label: "Distribution",
    capability: "manage_affiliates",
  },
  {
    href: "/admin/support",
    label: "Support inbox",
    capability: "manage_support",
  },
  {
    href: "/admin/support/follow-ups",
    label: "Customer follow-ups",
    capability: "manage_support",
  },
  {
    href: "/admin/reviews",
    label: "Customer reviews",
    capability: "publish_reviews",
  },
  {
    href: "/admin/business-email",
    label: "Business Email",
    capability: "manage_email",
  },
  {
    href: "/admin/features",
    label: "Feature Management",
    capability: "manage_features",
  },
  {
    href: "/admin/partners",
    label: "Partners",
    capability: "manage_affiliates",
  },
  {
    href: "/admin/custom-projects",
    label: "Custom Projects",
    capability: "manage_custom",
  },
  { href: "/admin/client-websites", label: "Client websites", capability: "manage_client_websites" },
  {
    href: "/admin/domains",
    label: "Domain orders",
    capability: "fulfill_domains",
  },
  {
    href: "/admin/content",
    label: "Editorial",
    capability: "manage_content",
  },
  {
    href: "/admin/insights",
    label: "Insights",
    capability: "view_company_finance",
  },
  {
    href: "/admin/affiliates",
    label: "Affiliates",
    capability: "manage_affiliates",
  },
  { href: "/admin", label: "Businesses", capability: "view_businesses" },
  {
    href: "/admin/prospects",
    label: "Sales Engine",
    capability: "view_sales_workspace",
  },
  { href: "/admin/prospects/outreach", label: "Founder Outreach Queue", capability: "view_sales_workspace" },
  {
    href: "/admin/broadcasts",
    label: "Broadcasts",
    capability: "send_broadcasts",
  },
  {
    href: "/admin/website-refunds",
    label: "Website refunds",
    capability: "manage_team",
  },
  { href: "/admin/team", label: "Team", capability: "manage_team" },
];

export function navFor(
  role: AdminRole,
  overrides: Record<string, boolean> = {},
): AdminNavItem[] {
  return ADMIN_NAV.flatMap((item): AdminNavItem[] => {
    // The same Team entry opens the member workspace without granting team administration.
    if (
      item.href === "/admin/team" &&
      !can(role, "manage_team", overrides) &&
      can(role, "growth_workspace", overrides)
    ) {
      return [
        { ...item, href: "/admin/growth", capability: "growth_workspace" },
      ];
    }
    return can(role, item.capability, overrides) ? [item] : [];
  });
}
