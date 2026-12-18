#!/usr/bin/env node

const crypto = require('crypto');

// Simple license key generator for Appx Admin app
// Uses base64 encoded JSON with optional HMAC signature

const SECRET_KEY = 'Appx-admin-secret-key-2025';

function generateLicenseKey(AppNmae, expiryDate, productId = 'Appx-ADMIN-PRO', features = [], maxDevices = 5) {
  const licenseData = {
    Appx: AppNmae,
    expiry: expiryDate,
    product: productId,
    features: features,
    maxDevices: maxDevices,
    issued: new Date().toISOString(),
    version: '1.0'
  };

  // Create HMAC signature for integrity
  const dataString = JSON.stringify(licenseData);
  const signature = crypto.createHmac('sha256', SECRET_KEY).update(dataString).digest('hex');

  const fullData = {
    data: licenseData,
    signature: signature
  };

  // Encode to base64
  const encoded = Buffer.from(JSON.stringify(fullData)).toString('base64');
  return encoded;
}

function generateDemoLicense() {
  return generateLicenseKey('Demo Appx', '2025-12-31', 'Appx-ADMIN-DEMO', ['demo'], 1);
}

function validateLicenseKeyFormat(key) {
  try {
    // Decode base64
    const decoded = Buffer.from(key, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);

    if (!parsed.data || !parsed.signature) {
      return null;
    }

    // Verify signature
    const dataString = JSON.stringify(parsed.data);
    const expectedSignature = crypto.createHmac('sha256', SECRET_KEY).update(dataString).digest('hex');

    if (parsed.signature !== expectedSignature) {
      return null;
    }

    // Check expiry
    const now = new Date();
    const expiry = new Date(parsed.data.expiry);
    if (now > expiry) {
      return { ...parsed.data, expired: true };
    }

    return parsed.data;
  } catch (error) {
    return null;
  }
}

function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log('Appx Admin License Key Generator');
    console.log('Usage:');
    console.log('  node generate-license.js demo                    # Generate demo license');
    console.log('  node generate-license.js custom <Appx> <expiry> [productId] [maxDevices]');
    console.log('  node generate-license.js validate <key>          # Validate license key format');
    console.log('');
    console.log('Examples:');
    console.log('  node generate-license.js demo');
    console.log('  node generate-license.js custom "My Appx" 2025-12-31 Appx-ADMIN-PRO 10');
    console.log('  node generate-license.js validate <base64-key>');
    return;
  }

  const command = args[0];

  switch (command) {
    case 'demo':
      const demoKey = generateDemoLicense();
      console.log('Generated Demo License Key:');
      console.log(demoKey);
      break;

    case 'custom':
      if (args.length < 3) {
        console.error('Error: custom command requires Appx name and expiry date');
        console.log('Usage: node generate-license.js custom <Appx> <expiry> [productId] [maxDevices]');
        process.exit(1);
      }

      const AppNmae = args[1];
      const expiryDate = args[2];
      const productId = args[3] || 'Appx-ADMIN-PRO';
      const maxDevices = args[4] ? parseInt(args[4]) : undefined;

      const customKey = generateLicenseKey(AppNmae, expiryDate, productId, undefined, maxDevices);
      console.log('Generated Custom License Key:');
      console.log(customKey);
      console.log('');
      console.log('License Details:');
      console.log(`Appx: ${AppNmae}`);
      console.log(`Expiry: ${expiryDate}`);
      console.log(`Product: ${productId}`);
      if (maxDevices) console.log(`Max Devices: ${maxDevices}`);
      break;

    case 'validate':
      if (args.length < 2) {
        console.error('Error: validate command requires a license key');
        process.exit(1);
      }

      const keyToValidate = args[1];
      const decoded = validateLicenseKeyFormat(keyToValidate);

      if (decoded) {
        console.log('License Key is Valid');
        console.log('Decoded Data:');
        console.log(JSON.stringify(decoded, null, 2));
      } else {
        console.log('License Key is Invalid');
      }
      break;

    default:
      console.error(`Unknown command: ${command}`);
      process.exit(1);
  }
}

main();