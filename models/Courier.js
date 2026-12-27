import mongoose from "mongoose";

const courierSchema = new mongoose.Schema(
  {
    externalIds: {
  hooks: {
    type: String,
    default: "",
    index: true,
  },
},
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },

    fullName: {
  type: String,
  default: "",
},

    phone: {
      type: String,
      required: true,
      unique: true,
    },

    vehicle: {
      type: String,
      required: true,
      enum: ["bike", "bicycle", "car", "van"],
    },

    city: {
  type: String,
  default: "",
},

vehicleRegistration: {
  type: String,
  default: "",
},

homeAddress: {
  type: String,
  default: "",
},

governmentIdType: {
  type: String,
  default: "",
},

governmentIdFront: {
  type: String,
  default: "",
},

governmentIdBack: {
  type: String,
  default: "",
},

vehiclePhoto: {
  type: String,
  default: "",
},

referralCode: {
  type: String,
  unique: true,
  default: "",
},

referralBalance: {
  type: Number,
  default: 0,
},

successfulReferrals: {
  type: Number,
  default: 0,
},

pendingReferrals: {
  type: Number,
  default: 0,
},

referralTotalEarned: {
  type: Number,
  default: 0,
},

referredBy: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Courier",
  default: null,
},

referredByCode: {
  type: String,
  default: "",
},

referralCountedAt: {
  type: Date,
  default: null,
},

    password: {
      type: String,
      required: true,
      minlength: 8,
    },

    isVerified: {
      type: Boolean,
      default: false,
    },

    approval: {
      type: String,
      enum: ["pending", "approved", "rejected", "paused"],
      default: "pending",
    },

    approvalNote: {
      type: String,
      default: "",
    },

    approvalUpdatedAt: {
      type: Date,
    },

    termsVersion: {
      type: Number,
      default: 0,
    },

    termsAcceptedAt: {
      type: Date,
    },

    agreementStatus: {
      type: String,
      enum: ["none", "waiting_upload", "submitted", "approved", "needs_correction"],
      default: "none",
    },

    agreementFiles: {
      type: [String],
      default: [],
    },

    agreementSubmittedAt: {
      type: Date,
    },

    agreementReviewedAt: {
      type: Date,
    },

    agreementNote: {
      type: String,
      default: "",
    },

    agreementHistory: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },

    verificationCode: {
      type: String,
    },

    verificationCodeExpires: {
      type: Date,
    },

    resetPasswordCode: {
      type: String,
    },

    resetPasswordCodeExpires: {
      type: Date,
    },

    deletedAt: {
      type: Date,
      default: null,
    },

    resetPasswordAttempts: {
      type: Number,
      default: 0,
    },

    resetPasswordWindowStart: {
      type: Date,
      default: null,
    },

    tokenVersion: {
      type: Number,
      default: 0,
    },

    privacyVersion: {
      type: Number,
      default: 0,
    },

    privacyAcceptedAt: {
      type: Date,
      default: null,
    },

    agreementTextVersion: {
      type: Number,
      default: 0,
    },

    agreementTextAcceptedAt: {
      type: Date,
      default: null,
    },

    rating: {
      type: Number,
      default: 5,
    },

    completedOrders: {
      type: Number,
      default: 0,
    },

   wallet: {
  available: {
    type: Number,
    default: 0,
  },

  paidByPlatform: {
    type: Number,
    default: 0,
  },

  pending: {
    type: Number,
    default: 0,
  },

  today: {
    type: Number,
    default: 0,
  },

  weekly: {
    type: Number,
    default: 0,
  },

  monthly: {
    type: Number,
    default: 0,
  },

  totalEarned: {
    type: Number,
    default: 0,
  },
},

bankAccount: {
  bankName: {
    type: String,
    default: "",
  },

  accountName: {
    type: String,
    default: "",
  },

  accountNumber: {
    type: String,
    default: "",
  },
},



    online: {
  type: Boolean,
  default: false,
},

expoPushToken: {
  type: String,
  default: "",
},
location: {
  type: {
    type: String,
    enum: ["Point"],
    default: "Point",
  },

  coordinates: {
    type: [Number], // [lng, lat]
    default: [0, 0],
  },

  lastUpdated: {
    type: Date,
    default: null,
  },
},
  },
  {
    timestamps: true,
  }
);

const PRIVATE_FIELDS = ["password", "resetPasswordCode", "resetPasswordCodeExpires", "resetPasswordAttempts", "resetPasswordWindowStart", "verificationCode"];

courierSchema.set("toJSON", {
  transform: (doc, ret) => {
    PRIVATE_FIELDS.forEach((key) => delete ret[key]);
    return ret;
  },
});

/* GEO INDEX */
courierSchema.index({ location: "2dsphere" });

/* Generate Referral Code */
courierSchema.pre("save", async function () {

  if (!this.referralCode) {

    const random = Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase();

    this.referralCode = `CORE-${random}`;
  }

});


const Courier = mongoose.model("Courier", courierSchema);

export default Courier;
