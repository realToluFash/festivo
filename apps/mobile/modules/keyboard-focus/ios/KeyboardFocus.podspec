Pod::Spec.new do |s|
  s.name           = 'KeyboardFocus'
  s.version        = '0.0.0'
  s.summary        = 'A view that takes focus from a hardware keyboard tells JS onFocus and onBlur on iOS, as it does on Android (sc-41330), and Tab follows the round a screen sets (sc-164484).'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,mm,swift}'
  s.public_header_files = 'SoirelyKeyOrder.h'
  s.frameworks = 'GameController'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20',
  }

  install_modules_dependencies(s)
end
