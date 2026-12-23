const BASE_URL = "https://sandbox.sslcommerz.com";

function getCredentials() {
  const store_id = process.env.SSLCOMMERZ_STORE_ID;
  const store_passwd = process.env.SSLCOMMERZ_STORE_PASSWORD;

  if (!store_id || !store_passwd) {
    throw new Error("SSLCommerz credentials are missing");
  }

  return { store_id, store_passwd };
}

async function requestGateway(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });

  if (!response.ok) {
    throw new Error("SSLCommerz request failed");
  }

  return response.json();
}

// Initialize payment
export function createPaymentSession(data) {
  return requestGateway(`${BASE_URL}/gwprocess/v4/api.php`, {
    method: "POST",
    body: new URLSearchParams({
      ...data,
      ...getCredentials(),
    }),
  });
}

// Verify payment
export function validatePayment(validationId) {
  const params = new URLSearchParams({
    ...getCredentials(),
    val_id: validationId,
    format: "json",
  });

  return requestGateway(
    `${BASE_URL}/validator/api/validationserverAPI.php?${params}`,
  );
}

// Check payment session
export function getSessionStatus(sessionKey) {
  const params = new URLSearchParams({
    ...getCredentials(),
    sessionkey: sessionKey,
    format: "json",
  });

  return requestGateway(
    `${BASE_URL}/validator/api/merchantTransIDvalidationAPI.php?${params}`,
  );
}
