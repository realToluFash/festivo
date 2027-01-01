Pod::Spec.new do |s|
  s.name           = 'DayChoice'
  s.version        = '0.0.0'
  s.summary        = 'Says when a day is chosen in the inline calendar inside it, the highlighted day included'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
