async function paginate(query, countFilter, req, { model, defaultLimit = 20 } = {}) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || defaultLimit, 1), 100);
  const [data, total] = await Promise.all([
    query.skip((page - 1) * limit).limit(limit),
    model.countDocuments(countFilter),
  ]);
  return { data, total, page, limit, pages: Math.ceil(total / limit) };
}
module.exports = paginate;
