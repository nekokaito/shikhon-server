import cloudinary from "../config/cloudinary.js";

export async function uploadImage(req, res) {
  if (!req.file) {
    return res.status(400).json({
      message: "Image is required",
    });
  }

  const image = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

  const result = await cloudinary.uploader.upload(image, {
    folder: "shikhon",
    resource_type: "image",
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
  });

  res.status(201).json({
    message: "Image uploaded successfully",
    image_url: result.secure_url,
    public_id: result.public_id,
  });
}
