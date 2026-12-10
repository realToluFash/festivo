Pod::Spec.new do |s|
  s.name           = 'AccessibilityOrder'
  s.version        = '0.0.0'
  s.summary        = "Turns on React Native's accessibility order on iOS, so VoiceOver follows experimental_accessibilityOrder (sc-105887)."
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,mm,swift}'
  s.public_header_files = 'SoirelyAccessibilityOrder.h'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20',
  }

  # React-featureflags and the rest of React Native's C++, with the headers and flags they need.
  install_modules_dependencies(s)
end
