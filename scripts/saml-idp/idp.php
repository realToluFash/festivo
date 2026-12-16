<?php
require '/app/vendor/autoload.php';
use App\Tests\Fixtures\Saml\TestIdentityProvider;
$name = $argv[1]; $cmd = $argv[2]; $arg = json_decode($argv[3] ?? '{}', true) ?: [];
function idp(string $name): TestIdentityProvider {
  $f = "/tmp/saml-idp-$name.json";
  if (!is_file($f)) {
    $key = openssl_pkey_new(['private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA]);
    $csr = openssl_csr_new(['commonName'=>$name], $key, ['digest_alg'=>'sha256']);
    $crt = openssl_csr_sign($csr, null, $key, 30, ['digest_alg'=>'sha256']);
    openssl_pkey_export($key, $pk); openssl_x509_export($crt, $pem);
    file_put_contents($f, json_encode(['k'=>$pk,'c'=>$pem]));
  }
  $d = json_decode(file_get_contents($f), true);
  return Closure::bind(fn($k,$c) => new TestIdentityProvider($k,$c), null, TestIdentityProvider::class)($d['k'],$d['c']);
}
$i = idp($name);
if ($cmd === 'metadata') { echo $i->metadata(); exit; }
$reply = $arg['reply']; $aud = $arg['audience']; $over = $arg['over'] ?? [];
foreach (['notBefore','notOnOrAfter'] as $t) if (isset($over[$t])) $over[$t] = new DateTimeImmutable($over[$t]);
if (array_key_exists('signedBy', $over)) $over['signedBy'] = $over['signedBy'] === null ? null : idp($over['signedBy']);
if ($cmd === 'refusal') { echo $i->refusal($reply, $arg['id'] ?? null, $arg['message']); exit; }
echo $i->response($reply, $aud, $over);
