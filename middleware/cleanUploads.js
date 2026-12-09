import fs from "fs";

const cleanUploads = (req, res, next) => {
  res.on("finish", () => {
    if (res.statusCode < 400 || !req.files) return;

    const files = Array.isArray(req.files) ? req.files : Object.values(req.files).flat();

    files.forEach((file) => {
      if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
    });
  });

  next();
};

export default cleanUploads;
