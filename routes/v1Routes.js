import express from "express";

import platformAuth from "../middleware/platformAuth.js";
import { deleteCampaign, saveCampaign } from "../controllers/campaignController.js";
import { listWithdrawals, setWithdrawalStatus } from "../controllers/withdrawalController.js";
import {
  assignDelivery,
  cancelPlatformDelivery,
  createDelivery,
  dispatchDelivery,
  failPlatformDelivery,
  getCourier,
  getCourierDocument,
  getDelivery,
  getDeliveryEvents,
  getDeliveryTracking,
  getNearbyCouriers,
  listCouriers,
  setCourierApproval,
  deleteCourier,
  updateDelivery,
} from "../controllers/platformController.js";
import { agreementTemplateInfo, courierAgreementPage, decideAgreement, saveAgreementTemplate } from "../controllers/agreementController.js";
import { templateUpload } from "../services/agreement.js";
import { listDocuments, notifyCouriers, putDocument, saveTerms, termsInfo } from "../controllers/termsController.js";
import { arrivalPhoto, cashProof } from "../controllers/cashController.js";
import { listCourierEmails } from "../controllers/courierEmailController.js";

const router = express.Router();

router.use(platformAuth);

router.post("/deliveries", createDelivery);
router.get("/deliveries/:id", getDelivery);
router.patch("/deliveries/:id", updateDelivery);
router.post("/deliveries/:id/cancel", cancelPlatformDelivery);
router.post("/deliveries/:id/fail", failPlatformDelivery);
router.post("/deliveries/:id/assign", assignDelivery);
router.post("/deliveries/:id/dispatch", dispatchDelivery);
router.get("/deliveries/:id/events", getDeliveryEvents);
router.get("/deliveries/:id/tracking", getDeliveryTracking);

router.get("/couriers/nearby", getNearbyCouriers);
router.put("/campaigns/:externalId", saveCampaign);
router.delete("/campaigns/:externalId", deleteCampaign);
router.get("/couriers", listCouriers);
router.post("/couriers/notify", notifyCouriers);
router.get("/couriers/:id", getCourier);
router.get("/couriers/:id/documents/:kind", getCourierDocument);
router.post("/couriers/:id/approval", setCourierApproval);
router.delete("/couriers/:id", deleteCourier);
router.get("/agreement/template", agreementTemplateInfo);
router.put("/agreement/template", templateUpload.single("file"), saveAgreementTemplate);
router.get("/terms", termsInfo);
router.put("/terms", saveTerms);
router.get("/documents", listDocuments);
router.put("/documents/:kind", putDocument);
router.get("/couriers/:id/agreement/pages/:page", courierAgreementPage);
router.post("/couriers/:id/agreement", decideAgreement);
router.get("/orders/:id/cash-proof", cashProof);
router.get("/orders/:id/arrival-photo/:kind", arrivalPhoto);
router.get("/withdrawals", listWithdrawals);
router.post("/withdrawals/:id/status", setWithdrawalStatus);
router.get("/emails", listCourierEmails);

export default router;
