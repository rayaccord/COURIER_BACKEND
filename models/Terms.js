import mongoose from "mongoose";

const termsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "courier",
    },

    text: {
      type: String,
      default: "",
    },

    version: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Terms", termsSchema, "terms");
