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

  console.error(error.message);

  res.status(500).json({
    success: false,
    message: "Internal server error",
  });

  if (error.code === "23505") {
    return res.status(409).json({
      message: "Record already exists",
    });
  }

  if (error.code === "23503") {
    return res.status(409).json({
      message: "Related record is missing or still in use",
    });
  }

  if (["22P02", "23502", "23514"].includes(error.code)) {
    return res.status(400).json({
      message: "Invalid data",
    });
  }
}
