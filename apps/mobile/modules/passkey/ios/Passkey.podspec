Pod::Spec.new do |s|
  s.name           = 'Passkey'
  s.version        = '0.0.0'
  s.summary        = 'The system passkey sheet, for two-factor'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AuthenticationServices', 'LocalAuthentication'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
