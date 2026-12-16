Pod::Spec.new do |s|
  s.name           = 'ScreenReaderFocus'
  s.version        = '0.0.0'
  s.summary        = 'Whether VoiceOver is on a given view (sc-147622).'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
end
