export function notFound(req, res) {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  // JSON errors
  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON body",
    });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      message: "Request body too large",
    });
  }

  // PostgreSQL errors
  if (error.code === "23505") {
    return res.status(409).json({
      success: false,
      message: "Record already exists",
    });
  }

  if (error.code === "23503") {
    return res.status(409).json({
      success: false,
      message: "Related record is missing or still in use",
    });
  }

  if (["22P02", "23502", "23514"].includes(error.code)) {
    return res.status(400).json({
      success: false,
      message: "Invalid data",
    });
  }

  // Multer errors
  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      success: false,
      message: "Image must not exceed 3 MB",
    });
  }

  if (error.name === "MulterError") {
    return res.status(400).json({
      success: false,
      message: "Invalid image upload",
    });
  }

  // Unknown errors
  console.error(error.message);

  return res.status(500).json({
    success: false,
    message: "Internal server error",
  });
}
