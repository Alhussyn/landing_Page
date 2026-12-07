const express = require('express');
const orderRepo = require('../repositories/order-repository');

function createAccountRouter({ db, middleware, publicOrderView }) {
  const router = express.Router();

  router.use(middleware.requireAuth);

  router.get('/profile', (req, res) => {
    res.json({ user: req.user });
  });

  router.get('/orders', (req, res) => {
    const orders = orderRepo.listOrdersByUserId(db, req.user.id).map(publicOrderView);
    res.json({ orders });
  });

  return router;
}

module.exports = {
  createAccountRouter
};
