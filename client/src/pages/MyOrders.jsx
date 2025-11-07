import React, { useEffect, useContext } from 'react';
import socket from '../socket';
import AuthContext from '../context/AuthContext';
import axios from '../api';

export default function MyOrders() {
  const { user } = useContext(AuthContext);
  const [orders, setOrders] = React.useState([]);

  useEffect(() => {
    if (!user) return;
    socket.emit('joinUserRoom', user.id);

    socket.on('order.updated', (data) => {
      // simplest: reload orders list
      loadOrders();
    });

    loadOrders();

    return () => socket.off('order.updated');
  }, [user]);

  async function loadOrders() {
    try {
      const res = await axios.get('/api/orders/my');
      setOrders(res.data);
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="container mt-4">
      <h3>My Orders</h3>
      {orders.map(o => (
        <div key={o._id} className="card mb-2 p-2">
          <div>Order #{o._id}</div>
          <div>Status: {o.status}</div>
          <div>Payment Verified: {o.paymentVerified ? 'Yes' : 'No'}</div>
        </div>
      ))}
    </div>
  );
}
