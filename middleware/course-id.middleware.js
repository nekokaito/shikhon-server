const courseIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validateCourseId(req, res, next) {
  const id = req.params.courseId ?? req.params.id;

  if (!courseIdPattern.test(id)) {
    return res.status(400).json({ message: "Invalid course ID" });
  }

  next();
}
