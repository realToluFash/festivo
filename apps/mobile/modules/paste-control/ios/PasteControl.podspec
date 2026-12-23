Pod::Spec.new do |s|
  s.name           = 'PasteControl'
  s.version        = '0.0.0'
  s.summary        = "Apple's paste control, able to paste from its first build"
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
