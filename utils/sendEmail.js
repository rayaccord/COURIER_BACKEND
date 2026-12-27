import dotenv from "dotenv";
dotenv.config();

import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const SENDER = "Hooks Food <noreply@getcoredispatch.cloud>";

export const sendCourierEmail = async (mail, idempotencyKey) => {
  const { error } = await resend.emails.send({ from: SENDER, ...mail }, { idempotencyKey });

  if (error) {
    throw Object.assign(new Error(error.message), { code: error.name });
  }
};

const sendEmail = async (to, subject, html) => {
  try {
    const { error } = await resend.emails.send({
      from: SENDER,
      to,
      subject,
      html,
    });

    if (error) {
      console.error("Resend Error:", error);
      throw new Error(error.message);
    }

    console.log(`Email sent successfully to ${to}`);
  } catch (error) {
    console.error("Email Error:", error);
    throw error;
  }
};

export default sendEmail;