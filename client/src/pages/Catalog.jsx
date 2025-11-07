import React, { useEffect, useState } from 'react';
import axios from '../api';
import socket from '../socket';

export default function Catalog() {
  const [products, setProducts] = useState([]);

  useEffect(() => {
    loadProducts();
    socket.on('products.changed', () => loadProducts());
    return () => socket.off('products.changed');
  }, []);

  async function loadProducts() {
    try {
      const res = await axios.get('/api/products');
      setProducts(res.data);
    } catch (err) {
      console.error(err);
    }
  }

  return (
    <div className="container mt-4">
      <h3>Catalog</h3>
      <div className="row">
        {products.map(p => (
          <div className="col-12 col-md-4" key={p._id}>
            <div className="card mb-3">
              <img src={p.image} className="card-img-top" alt={p.name} />
              <div className="card-body">
                <h5 className="card-title">{p.name}</h5>
                <p className="card-text">₹{p.price}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
