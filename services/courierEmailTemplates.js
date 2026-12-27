const SITE = "https://hooksfoodapp.com";

const SUPPORT = "support@hooksfoodapp.com";

const ORANGE = "#F97316";

const PARAGRAPH = "margin:0 0 14px 0;font-size:15px;line-height:24px;color:#3f3f46;";

const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (sign) => HTML[sign]);

const oneLine = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const withoutNumbers = (value) => value.replace(/\d(?:[\s-]?\d){6,}/g, "...");

const naira = (value) =>
  `₦${Number(value || 0).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, "")}`;

const text = (value) => ["text", value];

const rows = (...values) => ["rows", values.filter(Boolean)];

const openApp = ["button", "Open the courier app", `${SITE}/deliver-and-earn`];

const because = (reason) => (reason ? [text(`Reason: ${reason}`)] : []);

const question = text(`If you have a question, write to us at ${SUPPORT}.`);

const from = (shop) => (shop ? ` from ${shop}` : "");

const SUBJECTS = {
  approved: "Your courier account is approved",
  rejected: "Your courier account is not approved",
  paused: "Your courier account is paused",
  offer: "New delivery request",
  delivered: "Delivery finished",
  payout_sent: "Your payout was sent",
  payout_refused: "Your payout was not approved",
  payout_failed: "Your payout did not go through",
};

const BODIES = {
  approved: () => [
    text("Your Hooks courier account is approved. Sign in to the courier app and go online to get deliveries."),
    text("If something is still missing, for example the courier agreement, the app shows you."),
    openApp,
  ],

  rejected: ({ reason }) => [text("We could not approve your Hooks courier account."), ...because(reason), question],

  paused: ({ reason }) => [
    text("Your Hooks courier account is paused. You were signed out of the app and get no deliveries until it is approved again."),
    ...because(reason),
    question,
  ],

  offer: ({ shop, amount, until }) => [
    text(`Hooks offers you a delivery${from(shop)}. Answer in the courier app before ${until}.`),
    rows(["You earn", naira(amount)]),
    openApp,
  ],

  delivered: ({ shop, amount, reference, paidBy }) => [
    text(`You finished the delivery${from(shop)}. Thank you.`),
    rows(reference && ["Order", reference], ["You earned", naira(amount)]),
    text(paidBy ? `${paidBy} pays this amount to your bank account.` : "The amount is in your courier wallet."),
    openApp,
  ],

  payout_sent: ({ amount }) => [text(`We sent ${naira(amount)} to your bank account.`), openApp],

  payout_refused: ({ amount, reason }) => [
    text(`Your payout request of ${naira(amount)} was not approved. The money is back in your courier wallet.`),
    ...because(withoutNumbers(reason)),
    question,
  ],

  payout_failed: ({ amount, reason }) => [
    text(`Your payout of ${naira(amount)} did not go through. The money is back in your courier wallet.`),
    ...because(withoutNumbers(reason)),
    text("Please check your bank account in the app and ask again."),
    openApp,
  ],
};

const htmlBlock = ([kind, label, link]) => {
  if (kind === "text") {
    return `<tr><td style="padding:0 28px;"><p style="${PARAGRAPH}">${escape(label)}</p></td></tr>`;
  }

  if (kind === "button") {
    return `<tr><td align="center" style="padding:10px 28px 24px 28px;"><a href="${escape(link)}" style="display:inline-block;background:${ORANGE};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:10px;">${escape(label)}</a></td></tr>`;
  }

  const lines = label
    .map(
      ([name, value]) =>
        `<tr><td style="padding:8px 12px 8px 0;font-size:14px;line-height:20px;color:#3f3f46;border-bottom:1px solid #e4e4e7;">${escape(name)}</td><td align="right" style="padding:8px 0;font-size:14px;line-height:20px;color:#18181b;font-weight:bold;border-bottom:1px solid #e4e4e7;">${escape(value)}</td></tr>`
    )
    .join("");

  return `<tr><td style="padding:0 28px 18px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${lines}</table></td></tr>`;
};

const textBlock = ([kind, label, link]) => {
  if (kind === "text") return label;

  return kind === "button" ? `${label}: ${link}` : label.map(([name, value]) => `${name}: ${value}`).join("\n");
};

export const renderCourierEmail = (kind, name, values = {}) => {
  const subject = SUBJECTS[kind];

  const person = oneLine(name, 100);

  const blocks = [
    text(person ? `Hello ${person},` : "Hello,"),
    ...BODIES[kind]({
      ...values,
      shop: oneLine(values.shop, 120),
      reason: oneLine(values.reason, 300),
      reference: oneLine(values.reference, 60),
      paidBy: oneLine(values.paidBy, 60),
    }),
  ];

  const plain = `${blocks.map(textBlock).join("\n\n")}\n\nHooks Food\n${SITE}\n${SUPPORT}\n`;

  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:#141416;"><img src="${SITE}/email/banner.png" width="600" alt="Hooks" style="display:block;width:100%;max-width:600px;height:auto;border:0;"></td></tr>
<tr><td style="padding:32px 28px 0 28px;"><h1 style="margin:0 0 16px 0;font-size:22px;color:#18181b;">${escape(subject)}</h1></td></tr>
${blocks.map(htmlBlock).join("\n")}
<tr><td style="border-top:1px solid #e4e4e7;padding:20px 28px;" align="center">
<img src="${SITE}/logo.png" width="64" height="64" alt="Hooks" style="display:block;border:0;margin:0 auto 8px auto;">
<p style="margin:0;font-size:12px;color:#a1a1aa;line-height:18px;">Hooks Food. Feeding futures with tech.<br>
<a href="${SITE}" style="color:#a1a1aa;">hooksfoodapp.com</a> | <a href="mailto:${SUPPORT}" style="color:#a1a1aa;">${SUPPORT}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;

  return { subject, text: plain, html };
};
