const crypto = require("node:crypto");

function client({ id, pem }) {
  const key = crypto.createPrivateKey(pem);
  if (key.asymmetricKeyType !== "rsa") throw Error("Ongeldige sleutel");
  return async (route, body, method = body ? "POST" : "GET", psu = {}) => {
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const iat = Math.floor(Date.now()/1000);
    const data = encode({typ:"JWT", alg:"RS256", kid:id}) + "." +
      encode({iss:"enablebanking.com", aud:"api.enablebanking.com", iat, exp:iat+300});
    const token = data + "." + crypto.sign("RSA-SHA256", Buffer.from(data), key).toString("base64url");
    const response = await fetch("https://api.enablebanking.com/" + route, {
      method, redirect:"error", signal: AbortSignal.timeout(30000),
      headers:{ ...psu, Authorization:"Bearer " + token, "Content-Type":"application/json" },
      body:body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      const code = /^[A-Z_]+$/.test(problem.error) ? problem.error : "";
      const err = new Error("Enable Banking " + response.status + " " + code);
      err.status = response.status;
      throw err;
    }
    return method === "DELETE" ? null : response.json();
  };
}
module.exports = client;
