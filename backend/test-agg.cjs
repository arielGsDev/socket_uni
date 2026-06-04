const mongoose = require('mongoose');
mongoose.connect('mongodb://localhost:27018/ChatApp')
  .then(() => mongoose.connection.db.collection('themes').aggregate([{ $count: 'count' }]).toArray())
  .then(r => { console.log('Result:', JSON.stringify(r)); process.exit(0); })
  .catch(e => { console.log('ERROR:', e.message); process.exit(1); });
