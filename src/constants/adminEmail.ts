export const ADMIN_EMAIL_DOMAIN = "ikigaifinder.ai";
export const ADMIN_EMAIL_FROM = `steve@${ADMIN_EMAIL_DOMAIN}`;
export const VERIFICATION_SUBJECT = "Verify your email for Ikigai Finder";
export const EMAIL_SUBJECT_LIMIT = 160;
export const EMAIL_MESSAGE_LIMIT = 10_000;
export const IKIGAI_LINK = "{{ikigai_link}}";
export const EMAIL_BATCH_SIZE = 100;
export const INACTIVE_DAYS = ["any", "7", "14", "30", "60", "90", "180", "365"] as const;
