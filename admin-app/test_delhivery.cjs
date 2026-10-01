const https = require('https');

function makeRequest(locationName) {
  const data = JSON.stringify({
    pickup_time: "14:00:00",
    pickup_date: "2026-09-24",
    pickup_location: locationName,
    expected_package_count: 1
  });

  const options = {
    hostname: 'track.delhivery.com',
    port: 443,
    path: '/fm/request/new/',
    method: 'POST',
    headers: {
      'Authorization': 'Token 7457a2579e3a1553dcfe58077f39b02bae66ac1a',
      'Content-Type': 'application/json',
      'Content-Length': data.length
    }
  };

  const req = https.request(options, (res) => {
    let body = '';
    res.on('data', (chunk) => body += chunk);
    res.on('end', () => {
      console.log(`[${locationName}] Status: ${res.statusCode}`);
      console.log(`[${locationName}] Response: ${body}`);
    });
  });

  req.on('error', (e) => {
    console.error(`Problem with request: ${e.message}`);
  });

  req.write(data);
  req.end();
}

makeRequest("Rootsandleaves");
makeRequest("Roots and Leaves");
makeRequest("BHEEMAVARAPU SURFACE");
