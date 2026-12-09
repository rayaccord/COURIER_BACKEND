import Courier from "../models/Courier.js";

const EXPO_URL = () => process.env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send";

export const pushAllCouriers = async (title, body, data = {}) => {
  const couriers = await Courier.find({
    expoPushToken: { $type: "string", $ne: "" },
    approval: { $ne: "rejected" },
    deletedAt: null,
  }).select("expoPushToken").lean();

  const tokens = [...new Set(couriers.map((c) => c.expoPushToken))];

  for (let i = 0; i < tokens.length; i += 100) {
    const messages = tokens.slice(i, i + 100).map((to) => ({ to, sound: "default", title, body, data, priority: "high" }));

    try {
      await fetch(EXPO_URL(), {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(messages),
      });
    } catch (error) {
      console.log("Courier push failed:", error.message);
    }
  }

  return tokens.length;
};
